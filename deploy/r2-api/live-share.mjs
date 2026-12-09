import { applyUpdate, Array as YArray, Doc, Map as YMap, Text } from "yjs";

import { list, projectDatabase, read } from "./live-share-database.mjs";
import { projectShareCanvas } from "./live-share-canvas.mjs";

export const maxLiveDocumentBytes = 4 * 1024 * 1024;
export const liveImageType = "image/*";
export const liveFileType = "application/octet-stream";
export const livePdfType = "application/pdf";
const playback =
  /^(?:video\/(?:mp4|webm|ogg)|audio\/(?:mpeg|mp4|ogg|webm|wav|x-wav))$/i;
const enc = new TextEncoder();
const safeId = (value) =>
  typeof value === "string" &&
  value !== "." &&
  value !== ".." &&
  value.length > 0 &&
  enc.encode(value).length <= 200 &&
  !/[\u0000-\u001f]/.test(value);
const escape = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ],
  );
const pairs = (value) =>
  value instanceof YMap
    ? [...value.entries()]
    : value && typeof value === "object" && !Array.isArray(value)
      ? Object.entries(value)
      : [];

function encodeBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function withDoc(bytes, run) {
  if (
    !(bytes instanceof Uint8Array) ||
    !bytes.length ||
    bytes.length > maxLiveDocumentBytes
  )
    throw new Error("Invalid live-share document size");
  const doc = new Doc();
  try {
    applyUpdate(doc, bytes);
    if (doc.store.pendingStructs || doc.store.pendingDs)
      throw new Error("Incomplete live-share document");
    return run(doc);
  } finally {
    doc.destroy();
  }
}

export function liveWorkspaceDirectory(bytes) {
  return withDoc(bytes, (doc) => {
    const directory = new Map();
    for (const item of list(doc.getMap("meta").get("pages"))) {
      const id = read(item, "id"),
        title = read(item, "title");
      if (safeId(id) && !read(item, "trash"))
        directory.set(id, {
          title: typeof title === "string" ? title.slice(0, 1000) : "",
        });
    }
    return directory;
  });
}

function flatTableProps(block, key) {
  const direct = block.get("prop:" + key);
  if (direct) return new Map(pairs(direct));
  const prefix = "prop:" + key + ".";
  const entries = new Map();
  for (const [name, value] of block) {
    if (!name.startsWith(prefix)) continue;
    const prop = name.slice(prefix.length);
    const split = prop.lastIndexOf(".");
    if (split < 0) entries.set(prop, value);
    else {
      const id = prop.slice(0, split);
      const row = entries.get(id) ?? Object.create(null);
      if (typeof row === "object" && row !== null && !(row instanceof YMap)) {
        row[prop.slice(split + 1)] = value;
        entries.set(id, row);
      }
    }
  }
  return entries;
}

// Project reachable, page-visible blocks only. Raw Yjs updates, detached blocks,
// past edits, comments, workspace queries and private canvas layers are never
// sent to a visitor. Interactive views receive their own allowlisted DTOs.
export function projectLivePage(
  bytes,
  { title = "", directory, allowedLinks, excludedIds = [], includeCanvas = false, includeNative = false },
) {
  return withDoc(bytes, (doc) => {
    const blocks = doc.getMap("blocks");
    const root = [...blocks.values()].find(
      (block) =>
        block instanceof YMap && block.get("sys:flavour") === "affine:page",
    );
    if (!root) throw new Error("No visible page root");
    const media = new Map(),
      links = new Set(),
      visited = new Set(),
      notices = new Set(),
      widgets = [];
    const excluded = new Set(excludedIds);
    const canvas = [];
    let work = 0,
      chars = 0;
    function grantLink(id) {
      if (
        !safeId(id) ||
        excluded.has(id) ||
        !directory.has(id) ||
        (allowedLinks && !allowedLinks.has(id)) ||
        (!links.has(id) && links.size >= 49)
      )
        return;
      links.add(id);
      return { id, title: directory.get(id).title };
    }
    function linked(id, label) {
      const target = grantLink(id);
      if (!target) return escape(label || "关联文档（未开放）");
      return (
        '<button data-share-doc="' +
        escape(id) +
        '">' +
        escape(label.trim() || target.title || "打开关联文档") +
        "</button>"
      );
    }
    function label(value) {
      chars += value.length + 1;
      if (chars > 500_000) throw new Error("Live share text is too large");
      return value;
    }
    function widget(value) {
      if (widgets.length >= 100) return limited("部分组件超过分享展示上限。");
      const id = String(widgets.length);
      widgets.push({ id, ...value });
      return '<div data-share-widget="' + id + '"></div>';
    }
    function limited(message) {
      notices.add(message);
      return '<p class="share-db-note">［' + escape(message) + "］</p>";
    }
    function external(value, title) {
      if (typeof value !== "string" || value.length > 2048) return "";
      try {
        const url = new URL(value);
        if (
          url.protocol !== "https:" ||
          url.username ||
          url.password ||
          url.port
        )
          return "";
        return (
          '<a href="' +
          escape(label(url.href)) +
          '">' +
          escape(
            label(
              typeof title === "string" && title.trim()
                ? title.slice(0, 300)
                : url.hostname,
            ),
          ) +
          "</a>"
        );
      } catch (error) {
        if (!(error instanceof TypeError)) throw error;
        return "";
      }
    }
    function text(value) {
      const deltas =
        value instanceof Text
          ? value.toDelta()
          : typeof value === "string"
            ? [{ insert: value }]
            : list(value?.delta);
      return deltas
        .map(({ insert, attributes }) => {
          if (typeof insert !== "string") return "";
          label(insert);
          const ref = attributes?.reference;
          let html =
            ref?.type === "LinkedPage"
              ? linked(ref.pageId, insert)
              : external(attributes?.link, insert) ||
                escape(insert).replace(/\r?\n/g, "<br>");
          for (const [name, tag] of [
            ["bold", "strong"],
            ["italic", "em"],
            ["underline", "u"],
            ["strike", "del"],
            ["code", "code"],
          ]) {
            if (attributes?.[name] === true)
              html = "<" + tag + ">" + html + "</" + tag + ">";
          }
          return html;
        })
        .join("");
    }
    function renderChildren(block, depth) {
      return list(block.get("sys:children"))
        .map((id) => render(id, depth + 1))
        .join("");
    }
    function render(id, depth) {
      if (!safeId(id) || depth > 45 || visited.has(id)) return "";
      visited.add(id);
      if (++work > 12_000) throw new Error("Live share has too many blocks");
      const block = blocks.get(id);
      if (!(block instanceof YMap)) return "";
      const flavour = block.get("sys:flavour");
      const get = (key) => block.get("prop:" + key);
      switch (flavour) {
        case "affine:note":
          if (get("displayMode") === "edgeless" ||
            (!get("displayMode") && get("hidden") === true)) {
            if (includeCanvas) notices.add("白板中的便笺未公开。");
            return "";
          }
          return renderChildren(block, depth);
        case "affine:paragraph": {
          const type = get("type");
          const tag = /^h[1-6]$/.test(type)
            ? type
            : type === "quote"
              ? "blockquote"
              : "p";
          return (
            "<" +
            tag +
            (tag === "p" && get("firstLineIndent") === true
              ? ' class="share-first-line-indent"'
              : "") +
            ">" +
            text(get("text")) +
            "</" +
            tag +
            ">" +
            renderChildren(block, depth)
          );
        }
        case "affine:list": {
          const title = text(get("text"));
          const child = renderChildren(block, depth);
          if (get("type") === "toggle")
            return (
              "<details><summary>" + title + "</summary>" + child + "</details>"
            );
          const tag = get("type") === "numbered" ? "ol" : "ul";
          const check =
            get("type") === "todo"
              ? get("checked") === true
                ? "☑ "
                : "☐ "
              : "";
          return (
            "<" + tag + "><li>" + check + title + child + "</li></" + tag + ">"
          );
        }
        case "affine:code":
          return "<pre><code>" + text(get("text")) + "</code></pre>";
        case "affine:divider":
          return "<hr>";
        case "affine:callout": {
          const icon = get("icon");
          const emoji =
            read(icon, "type") === "emoji" ? read(icon, "unicode") : undefined;
          return (
            '<aside class="share-callout">' +
            "<div>" +
            escape(typeof emoji === "string" ? emoji.slice(0, 24) : "💡") +
            " " +
            text(get("text")) +
            "</div>" +
            renderChildren(block, depth) +
            "</aside>"
          );
        }
        case "affine:latex": {
          const latex = get("latex");
          return typeof latex === "string" && latex.trim()
            ? latex.length <= 4000
              ? widget({ kind: "math", latex: label(latex) })
              : limited("该公式超过实时渲染上限。")
            : "<p>［空公式］</p>";
        }
        case "affine:bookmark":
        case "affine:embed-youtube":
        case "affine:embed-loom":
        case "affine:embed-figma":
        case "affine:embed-github":
        case "affine:embed-iframe": {
          const title = get("title") || get("caption");
          const anchor = external(get("url"), title);
          if (!anchor) return limited("外链不可用或不符合安全要求。");
          return '<aside class="share-link-card">' + anchor + "</aside>";
        }
        case "affine:image":
        case "affine:attachment": {
          const id = get("sourceId"),
            image = flavour === "affine:image";
          const rawType = get("type");
          const type = image
            ? liveImageType
            : typeof rawType === "string" &&
                (rawType.toLowerCase() === livePdfType ||
                  playback.test(rawType))
              ? rawType.toLowerCase()
              : liveFileType;
          if (!safeId(id))
            return limited(
              image ? "图片未同步或已移除。" : "附件未同步或已移除。",
            );
          if (media.size >= 1000 && !media.has(id))
            throw new Error("Live share has too much media");
          const name = get(image ? "caption" : "name");
          const label =
            typeof name === "string" && name
              ? name.slice(0, 300)
              : image
                ? "图片"
                : "文件附件";
          if (
            !media.has(id) ||
            media.get(id).type === liveFileType ||
            (type === livePdfType && get("embed") === true)
          )
            media.set(id, {
              id,
              type,
              name: label,
              ...(type === livePdfType && get("embed") === true
                ? { preview: true }
                : {}),
            });
          return (
            '<div data-share-media="' +
            escape(id) +
            '" data-share-alt="' +
            escape(label) +
            '"></div>' +
            (!image ? renderChildren(block, depth) : "")
          );
        }
        case "affine:embed-linked-doc":
        case "affine:embed-edgeless-linked-doc":
        case "affine:embed-synced-doc":
        case "affine:embed-edgeless-synced-doc":
          return "<p>" + linked(get("pageId"), "") + "</p>";
        case "affine:database": {
          if (widgets.length >= 100)
            return limited("部分组件超过分享展示上限。");
          const database = projectDatabase({
            get,
            rowIds: list(block.get("sys:children")),
            row: (rowId) => {
              if (!safeId(rowId)) return;
              const row = blocks.get(rowId);
              if (
                !(row instanceof YMap) ||
                !["affine:paragraph", "affine:list"].includes(
                  row.get("sys:flavour"),
                )
              )
                return;
              const value = row.get("prop:text");
              let reference;
              const deltas = value instanceof Text ? value.toDelta() : [];
              if (
                deltas.length === 1 &&
                deltas[0].attributes?.reference?.type === "LinkedPage"
              )
                reference = deltas[0].attributes.reference.pageId;
              return {
                text:
                  typeof value === "string" || value instanceof Text
                    ? value
                    : "",
                reference,
              };
            },
            link: grantLink,
            label,
            notice: (warning) => notices.add(warning),
          });
          if (database.warning) notices.add(database.warning);
          return widget({ kind: "database", ...database });
        }
        case "affine:table": {
          const order = ([key, value]) => String(read(value, "order") ?? key);
          const sorted = (entries) =>
            [...entries]
              .sort((a, b) =>
                order(a) < order(b) ? -1 : order(a) === order(b) ? 0 : 1,
              )
              .map(([key]) => key);
          const rows = sorted(flatTableProps(block, "rows")),
            cols = sorted(flatTableProps(block, "columns"));
          const cells = flatTableProps(block, "cells");
          if (rows.length * cols.length > 5000)
            throw new Error("Live-share table exceeds limits");
          return (
            "<table><tbody>" +
            rows
              .map(
                (row) =>
                  "<tr>" +
                  cols
                    .map(
                      (col) =>
                        "<td>" +
                        text(read(cells.get(row + ":" + col), "text")) +
                        "</td>",
                    )
                    .join("") +
                  "</tr>",
              )
              .join("") +
            "</tbody></table>"
          );
        }
        case "affine:surface": {
          // Every document has a surface, even without any canvas content.
          const elements = read(get("elements"), "value");
          if (includeCanvas && depth === 1) {
            const projected = projectShareCanvas(elements);
            // Only use the root's actual surface and only up to the projection limit.
            if (!canvas.length) canvas.push(...projected.elements);
            if (projected.omitted || list(block.get("sys:children")).length)
              notices.add("白板仅公开支持的图形、独立文本和笔迹；其他元素未公开。");
            return "";
          }
          if (
            list(block.get("sys:children")).length ||
            pairs(elements).length
          )
            notices.add("无边画布内容不在此文档的公开范围内。");
          return "";
        }
        case "affine:surface-ref":
        case "affine:frame":
        case "affine:edgeless-text":
          return limited("无边画布内容不在此文档的公开范围内。");
        case "affine:data-view":
          return limited("跨文档数据视图不公开工作区查询结果。");
        case "affine:embed-html":
          return limited("外部 HTML 不在访客页运行。");
        case "affine:embed-ai-chat":
          return limited("AI 会话不在访客分享范围内。");
        case "affine:transcription": {
          const body = renderChildren(block, depth);
          return body
            ? "<details><summary>音频转录</summary>" + body + "</details>"
            : "<p>［未生成可分享的转录文本］</p>";
        }
        default:
          return limited("此组件尚不支持实时分享。");
      }
    }
    const html = renderChildren(root, 0);
    const liveTitle = root.get("prop:title");
    const renderedTitle =
      (typeof liveTitle === "string" || liveTitle instanceof Text
        ? liveTitle.toString()
        : "") || title;
    return {
      title: renderedTitle.slice(0, 1000) || "无标题",
      html: html.trim() || "<p>此页面没有可实时分享的正文。</p>",
      media: [...media.values()],
      links: [...links],
      widgets,
      notices: [...notices],
      ...(canvas.length ? { canvas } : {}),
      ...(includeNative ? {
        nativeUpdate: encodeBase64(bytes),
        relatedDocuments: [...links].map((id) => ({ id, title: directory.get(id)?.title ?? "" })),
      } : {}),
    };
  });
}
