import type { BlockSnapshot } from "@blocksuite/affine/store";

import { pageFontFaceCss } from "../doc/page-fonts";
import { renderSharedDatabase } from "./share-database";
import { type SharedFont, sharedFontStyles, sharedPageFontBase } from "./share-font";

export const shareImageType = /^(?:image\/(?:png|jpeg|gif|webp|avif|bmp))$/;
const safeImage =
  /^data:image\/(?:png|jpeg|gif|webp|avif|bmp);base64,[\w+/]+=*$/i;
const elements = new Set(
  "address article aside b blockquote br caption code dd del details div dl dt em figcaption figure h1 h2 h3 h4 h5 h6 hr i ins kbd li mark ol p pre s samp section small span strong sub summary sup table tbody td th thead tfoot tr u ul var".split(
    " ",
  ),
);
const safeClasses = new Set(
  "share-db share-db-title share-db-view-name share-calendar-heading share-calendar-grid share-calendar-weekday share-calendar-cell share-calendar-date share-calendar-event share-db-note share-board share-board-column share-board-heading share-board-card share-board-label share-board-title share-board-count share-db-detail share-db-table share-callout share-link-card".split(
    " ",
  ),
);
safeClasses.add("share-first-line-indent");
const discard = new Set(
  "base embed form frame frameset iframe input link math meta noscript object script select style svg template textarea".split(
    " ",
  ),
);

export type SharedMediaReference = { id: string; name: string; type: string };
export const mediaMarker = (id: string) =>
  `__AFFINE_SHARE_MEDIA_${encodeURIComponent(id)}__`;

// Reconstruct known media URLs rather than trusting arbitrary iframe attributes.
export function safeSharedVideoUrl(value: string): string | undefined {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port)
      return;
    const host = url.hostname.toLowerCase();
    let youtubeId: string | null | undefined;
    if (host === "youtu.be") youtubeId = url.pathname.slice(1);
    else if (
      host === "www.youtube.com" ||
      host === "youtube.com" ||
      host === "www.youtube-nocookie.com"
    ) {
      youtubeId =
        url.pathname === "/watch"
          ? url.searchParams.get("v")
          : /^\/embed\/([A-Za-z0-9_-]{11})$/.exec(url.pathname)?.[1];
    }
    if (youtubeId && /^[A-Za-z0-9_-]{11}$/.test(youtubeId))
      return `https://www.youtube-nocookie.com/embed/${youtubeId}`;
    if (host === "www.loom.com" || host === "loom.com") {
      const id = /^\/(?:share|embed)\/([a-f0-9]{32})\/?$/i.exec(
        url.pathname,
      )?.[1];
      if (id) return `https://www.loom.com/embed/${id}`;
    }
    if (
      host === "www.bilibili.com" ||
      host === "bilibili.com" ||
      host === "player.bilibili.com"
    ) {
      const bv =
        /^\/video\/(BV[A-Za-z0-9]{10})(?:\/|$)/.exec(url.pathname)?.[1] ??
        (url.pathname === "/player.html" ? url.searchParams.get("bvid") : null);
      const av =
        /^\/video\/av([0-9]+)(?:\/|$)/i.exec(url.pathname)?.[1] ??
        (url.pathname === "/player.html" ? url.searchParams.get("aid") : null);
      if (bv && /^BV[A-Za-z0-9]{10}$/.test(bv))
        return `https://player.bilibili.com/player.html?bvid=${bv}&autoplay=0`;
      if (av && /^[0-9]{1,20}$/.test(av))
        return `https://player.bilibili.com/player.html?aid=${av}&autoplay=0`;
    }
  } catch {
    /* Invalid URLs are not embeddable. */
  }
  return undefined;
}

// Parse in an inert template and rebuild only formatting and inline raster images.
export function sanitizeSharedHtml(
  html: string,
  inlineImages?: ReadonlyMap<string, string>,
  media: readonly SharedMediaReference[] = [],
  databases?: ReadonlyMap<string, BlockSnapshot>,
  titles?: ReadonlyMap<string, string>,
  references?: {
    allowed: ReadonlySet<string>;
    base?: string;
    found?: Set<string>;
  },
  linkedImages?: ReadonlyMap<string, SharedMediaReference>,
  live?: { widgets: ReadonlySet<string> },
) {
  const source = document.createElement("template");
  const output = document.createElement("template");
  source.innerHTML = html;
  const doc = output.content.ownerDocument;
  const allowedMedia = new Map(
    media.map((item) => [mediaMarker(item.id), item.id]),
  );
  const ids = new Set(media.map((item) => item.id));

  function acceptReference(id: string) {
    if (!references?.allowed.has(id)) return false;
    references.found?.add(id);
    return true;
  }

  function copy(node: Node, parent: Node, depth: number) {
    if (depth > 100) return;
    if (node.nodeType === Node.TEXT_NODE) {
      parent.append(doc.createTextNode(node.textContent ?? ""));
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node as Element;
    const tag = element.localName;
    if (element.namespaceURI !== "http://www.w3.org/1999/xhtml") return;
    if (tag === "p" && databases) {
      const block = databases.get(element.textContent ?? "");
      if (block) {
        const view = renderSharedDatabase(doc, block, titles, acceptReference);
        if (view) {
          parent.append(view);
          return;
        }
      }
    }
    const embeddedId = tag === "div" ? element.dataset.shareMedia : null;
    const mediaId =
      embeddedId && ids.has(embeddedId)
        ? embeddedId
        : tag === "p"
          ? allowedMedia.get(element.textContent ?? "")
          : undefined;
    if (mediaId) {
      const slot = doc.createElement("div");
      slot.dataset.shareMedia = mediaId;
      if (tag === "div" && element.dataset.shareAlt !== undefined)
        slot.dataset.shareAlt = element.dataset.shareAlt.slice(0, 300);
      parent.append(slot);
      return;
    }
    const widget = tag === "div" ? element.dataset.shareWidget : undefined;
    if (widget && live?.widgets.has(widget)) {
      const slot = doc.createElement("div");
      slot.dataset.shareWidget = widget;
      parent.append(slot);
      return;
    }
    const href = tag === "a" ? element.getAttribute("href") : null;
    let reference = tag === "button" ? element.dataset.shareDoc : null;
    if (href && references?.base && href.startsWith(references.base + "/")) {
      const suffix = href.slice(references.base.length + 1);
      try {
        reference = decodeURIComponent(suffix.split("?")[0]);
      } catch {
        /* Invalid reference. */
      }
    }
    if (reference && acceptReference(reference)) {
      const button = doc.createElement("button");
      button.type = "button";
      button.dataset.shareDoc = reference;
      button.textContent = element.textContent;
      parent.append(button);
      return;
    }
    if (tag === "a" || tag === "iframe") {
      const video = safeSharedVideoUrl(
        element.getAttribute(tag === "a" ? "href" : "src") ?? "",
      );
      if (video) {
        const frame = doc.createElement("iframe");
        frame.setAttribute("src", video);
        frame.setAttribute("title", "视频");
        frame.setAttribute("loading", "lazy");
        frame.setAttribute("referrerpolicy", "strict-origin");
        frame.setAttribute(
          "sandbox",
          "allow-scripts allow-same-origin allow-presentation",
        );
        frame.setAttribute(
          "allow",
          "fullscreen; encrypted-media; picture-in-picture",
        );
        frame.setAttribute("allowfullscreen", "");
        parent.append(frame);
        return;
      }
    }
    if (href && live) {
      try {
        const external = new URL(href);
        if (
          external.protocol === "https:" &&
          !external.username &&
          !external.password &&
          !external.port
        ) {
          const anchor = doc.createElement("a");
          anchor.href = external.href;
          anchor.rel = "noopener noreferrer";
          anchor.target = "_blank";
          anchor.textContent = element.textContent;
          parent.append(anchor);
          return;
        }
      } catch {
        // Invalid or relative links remain inert text.
      }
    }
    if (discard.has(tag)) return;
    if (tag === "img") {
      const src = element.getAttribute("src") ?? "";
      const linked = linkedImages?.get(src);
      if (linked && ids.has(linked.id) && shareImageType.test(linked.type)) {
        const slot = doc.createElement("div");
        slot.dataset.shareMedia = linked.id;
        slot.dataset.shareAlt = (
          element.getAttribute("title") || linked.name
        ).slice(0, 300);
        parent.append(slot);
        return;
      }
      const data = inlineImages ? inlineImages.get(src) : src;
      if (data && safeImage.test(data)) {
        const image = doc.createElement("img");
        image.setAttribute("src", data);
        image.setAttribute("alt", element.getAttribute("alt") ?? "");
        if (element.hasAttribute("title"))
          image.setAttribute("title", element.getAttribute("title") ?? "");
        parent.append(image);
      }
      return;
    }
    const target = elements.has(tag) ? doc.createElement(tag) : parent;
    if (target !== parent) {
      const classes = (element.getAttribute("class") ?? "")
        .split(/\s+/)
        .filter((name) => safeClasses.has(name));
      if (classes.length)
        (target as Element).setAttribute("class", classes.join(" "));
      for (const attribute of ["start", "colspan", "rowspan"]) {
        const value = element.getAttribute(attribute);
        if (value && /^\d{1,4}$/.test(value))
          (target as Element).setAttribute(attribute, value);
      }
      if (tag === "details" && element.hasAttribute("open"))
        (target as Element).setAttribute("open", "");
      parent.append(target);
    }
    for (const child of element.childNodes) copy(child, target, depth + 1);
  }

  for (const child of source.content.childNodes) copy(child, output.content, 0);
  return output.innerHTML;
}

export function sharedFrameDocument(
  html: string,
  media: readonly SharedMediaReference[] = [],
  linkedIds: readonly string[] = [],
  font?: SharedFont,
  live?: { widgets: ReadonlySet<string> },
) {
  const typography = sharedFontStyles(font);
  const base = typography.page && sharedPageFontBase();
  const fontSource = base ? base.origin : "'none'";
  const fontCss = base && typography.page ? pageFontFaceCss(typography.page, base.href) : "";
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; font-src ${fontSource}; media-src blob:; style-src 'unsafe-inline'; frame-src https://www.youtube-nocookie.com https://player.bilibili.com https://www.loom.com; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<style>
  ${fontCss}
    p.share-first-line-indent{text-indent:2em;text-indent:2ic}
  :root{color-scheme:light dark}
  body{font-family:${typography.family};font-size:${typography.size}px;line-height:1.6;color:CanvasText;background:transparent;margin:0;padding:0 0 3rem;overflow-wrap:anywhere;display:flow-root}
  p{margin:.45em 0}h1,h2,h3,h4,h5,h6{line-height:1.35;margin:.95em 0 .4em;font-weight:600}h1{font-size:1.75em}h2{font-size:1.5em}h3{font-size:1.25em}
  ul,ol,blockquote,pre{margin-block:.6em}summary{cursor:pointer}a{color:var(--share-link,#1769aa)}
  iframe{display:block;width:100%;aspect-ratio:16/9;border:0;margin:1rem 0}img{display:block;max-width:100%;height:auto;margin:1rem auto}
  .private-shared-media-item.is-image button{aspect-ratio:auto;min-height:44px;background:rgba(127,127,127,.12);color:inherit}
  .private-shared-media-item.is-file button{aspect-ratio:auto;min-height:44px;background:rgba(127,127,127,.12);color:inherit}
  .private-shared-media-item{width:100%;margin:1rem 0}.private-shared-media-item video,.private-shared-media-item audio{display:block;width:100%;max-width:100%;border-radius:6px}.private-shared-media-item button{display:flex;width:100%;aspect-ratio:16/9;align-items:center;justify-content:center;background:#1d1d1d;color:white;border:0;border-radius:6px;font:inherit;cursor:pointer}.private-shared-media-item button:disabled{opacity:.65}pre{white-space:pre-wrap;background:rgba(127,127,127,.1);padding:.75rem}
  .share-db{margin:1.5rem 0;overflow:auto}.share-db-title{margin:.5rem 0;font-size:1rem}.share-db-view-name{color:#666;font-size:.8rem;margin-bottom:.6rem}.share-calendar-heading{font-weight:600;margin:.5rem 0}.share-calendar-grid{display:grid;grid-template-columns:repeat(7,minmax(76px,1fr));min-width:532px;border-top:1px solid #ddd;border-left:1px solid #ddd}.share-calendar-weekday{text-align:center;font-size:.75rem;color:#777;padding:.35rem;border-right:1px solid #ddd;border-bottom:1px solid #ddd}.share-calendar-cell{min-height:78px;border-right:1px solid #ddd;border-bottom:1px solid #ddd;padding:4px;box-sizing:border-box}.share-calendar-date{font-size:.75rem;color:#777}.share-calendar-event{font-size:.75rem;background:#e5edff;border-radius:4px;padding:2px 4px;margin-top:3px;overflow-wrap:anywhere}.share-board{display:flex;gap:12px;overflow:auto}.share-board-column{min-width:170px;flex:1}.share-board-heading{font-size:.8rem;color:#666;padding:.35rem 0}.share-board-label{display:inline-block;background:#edf1f7;border-radius:4px;padding:2px 6px;font-size:.75rem}.share-board-count{margin-left:6px;color:#888;font-size:.75rem}.share-board-title{margin-bottom:10px}.share-board-card{border:1px solid #ddd;border-radius:6px;padding:8px;margin:6px 0;min-height:36px;font-size:.85rem}.share-db-note{font-size:.75rem;color:#777}.share-db-detail{margin-top:.75rem;font-size:.85rem}.share-db-detail summary{cursor:pointer;color:#666}.share-db-table{margin-top:.5rem;font-size:.8rem}
  button[data-share-doc]{display:inline;padding:0;border:0;background:none;color:var(--share-link, #1769aa);font:inherit;text-align:start;text-decoration:underline;cursor:pointer;overflow-wrap:anywhere}button[data-share-doc]:focus-visible{outline:2px solid currentColor} @media(prefers-color-scheme:dark){:root{--share-link:#73bfff}}
  .share-callout,.share-link-card{border:1px solid color-mix(in srgb,currentColor 20%,transparent);border-radius:.6rem;padding:.65rem 1rem;margin:1rem 0}.share-callout{background:color-mix(in srgb,currentColor 5%,transparent)}.share-link-card a{color:var(--share-link,#1769aa)}
  .share-pdf{border:1px solid color-mix(in srgb,currentColor 18%,transparent);border-radius:8px;overflow:hidden}.share-pdf-viewport{background:color-mix(in srgb,currentColor 7%,transparent);min-height:9rem;display:grid;place-items:center}.share-pdf canvas{max-width:100%;height:auto;background:#fff}.share-pdf nav,.share-pdf-actions{display:flex;justify-content:center;align-items:center;gap:.6rem;padding:.4rem;flex-wrap:wrap}.share-pdf nav button,.share-pdf-actions button{display:inline-block;width:auto;aspect-ratio:auto;min-height:30px;background:transparent;color:inherit;border:1px solid #888;padding:2px 8px}.share-pdf nav span{font-variant-numeric:tabular-nums}
  .share-native{--line:color-mix(in srgb,currentColor 23%,transparent);--soft:color-mix(in srgb,currentColor 7%,transparent);margin:1.25rem 0;border:1px solid var(--line);border-radius:.75rem;padding:.75rem;min-width:0}.share-native h2{font-size:1.05rem;margin:0 0 .5rem}.share-native h3{font-size:.92rem;margin:.35rem 0}.share-native nav{display:flex;gap:.35rem;flex-wrap:wrap;align-items:center;margin:.35rem 0 .6rem}.share-native button:not([data-share-doc]){font:inherit;cursor:pointer;color:inherit;background:var(--soft);border:1px solid var(--line);border-radius:.35rem;padding:.18rem .5rem;text-align:start}.share-native button[aria-pressed=true]{outline:1px solid currentColor}.share-native button:focus-visible{outline:2px solid currentColor}.share-native .share-scroll{overflow:auto}.share-native .share-board-column{background:var(--soft);border-radius:.5rem;padding:.4rem}.share-native .share-board-card{width:100%;display:block}.share-native .share-calendar-cell,.share-native .share-calendar-weekday,.share-native .share-calendar-grid{border-color:var(--line)}.share-native .share-calendar-event{display:block;width:100%;margin-top:.2rem}.share-native .share-db-note{color:inherit;opacity:.8}.share-native .share-record{margin-top:.65rem;background:var(--soft);border-radius:.5rem;padding:.65rem}.share-native dl{display:grid;grid-template-columns:minmax(6rem,1fr) minmax(0,2fr);gap:.25rem .5rem;margin:.4rem 0}.share-native dd{margin:0}.share-native td,.share-native th{border-color:var(--line);text-align:start}.share-native math{max-width:100%}.share-file-download{display:inline-block;padding:.25rem .65rem;color:var(--share-link,#1769aa)}
  table{border-collapse:collapse}th,td{border:1px solid #888;padding:.4rem}blockquote{border-inline-start:3px solid #888;padding-inline-start:1rem}figure{margin-inline:0}
</style></head><body>${sanitizeSharedHtml(html, undefined, media, undefined, undefined, { allowed: new Set(linkedIds) }, undefined, live)}</body></html>`;
}
