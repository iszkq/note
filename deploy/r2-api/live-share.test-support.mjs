import assert from "node:assert/strict";
import {
  Array as YArray,
  Doc,
  encodeStateAsUpdate,
  Map as YMap,
  Text,
} from "yjs";

function block(doc, id, flavour, children = [], props = {}) {
  const block = new YMap(),
    order = new YArray();
  order.push(children);
  block.set("sys:id", id);
  block.set("sys:flavour", flavour);
  block.set("sys:children", order);
  for (const [key, value] of Object.entries(props))
    block.set("prop:" + key, value);
  doc.getMap("blocks").set(id, block);
  return block;
}

function serialise(doc) {
  const bytes = encodeStateAsUpdate(doc);
  return bytes;
}

// Match BlockSuite native2Y: database columns, views and cell data are nested
// Y.Map/Y.Array instances, not just JSON literals.
export function native(value) {
  if (Array.isArray(value)) {
    const result = new YArray();
    result.push(value.map(native));
    return result;
  }
  if (value && Object.getPrototypeOf(value) === Object.prototype)
    return new YMap(
      Object.entries(value).map(([key, item]) => [key, native(item)]),
    );
  return value;
}

export const filter = (name, fn, value) => ({
  type: "filter",
  left: { type: "ref", name },
  function: fn,
  args: value === undefined ? [] : [{ type: "literal", value }],
});
export const all = (...conditions) => ({
  type: "group",
  op: "and",
  conditions,
});

export async function checkLiveShareContract({ owner, read }) {
  const workspace = "workspaces/live-test";
  const shared = workspace + "/shares/root";
  const password = "read-only-shared-test";
  const directory = new Doc();
  directory.getMap("meta").set("pages", [
    { id: "root", title: "root" },
    { id: "child", title: "child" },
    { id: "unlinked", title: "private" },
  ]);
  const main = new Doc(),
    child = new Doc(),
    unrelated = new Doc();
  const text = new Text();
  text.insert(0, "第一版");
  block(main, "page", "affine:page", ["note", "hidden-note", "surface"], {
    title: "公开标题",
  });
  block(main, "note", "affine:note", [
    "p",
    "page-link",
    "image",
    "db",
    "file",
    "pdf",
  ]);
  block(main, "file", "affine:attachment", [], {
    sourceId: "document-file",
    name: "sample.html",
    type: "text/html",
  });
  block(main, "pdf", "affine:attachment", [], {
    sourceId: "shared-pdf",
    name: "test.pdf",
    type: "application/pdf",
    embed: true,
  });
  const eventTitle = new Text("首个活动");
  block(main, "db", "affine:database", ["event"], {
    title: new Text("发布日历"),
    views: native([
      {
        mode: "calendar",
        name: "月份",
        filter: all(),
        date: { startColumnId: "date" },
        card: { visiblePropertyIds: [] },
      },
    ]),
    columns: native([{ id: "date", name: "开始日期", type: "date" }]),
    cells: native({ event: { date: { value: Date.UTC(2026, 11, 5) } } }),
  });
  block(main, "event", "affine:paragraph", [], { text: eventTitle });
  block(main, "hidden-note", "affine:note", ["hidden-text"], {
    displayMode: "edgeless",
  });
  block(main, "hidden-text", "affine:paragraph", [], {
    text: "PRIVATE CANVAS",
  });
  block(main, "surface", "affine:surface", [], {
    elements: native({
      value: {
        diagram: { type: "shape", shapeType: "rect", xywh: "[10,0,100,50]",
          text: new Text("OPEN DIAGRAM"), unrelatedSecret: "SECRET SHAPE FIELD" },
        grouped: { type: "group", title: "SECRET GROUP" },
      },
    }),
  });
  block(main, "p", "affine:paragraph", [], { text, type: "text" });
  block(main, "page-link", "affine:embed-linked-doc", [], { pageId: "child" });
  block(main, "image", "affine:image", [], {
    sourceId: "image",
    caption: "原图",
  });
  block(main, "orphan", "affine:paragraph", [], { text: "DETACHED PRIVATE" });
  block(child, "page", "affine:page", ["note"], { title: "关联页" });
  block(child, "note", "affine:note", ["p", "nested", "child-media"]);
  block(child, "p", "affine:paragraph", [], { text: "CHILD CONTENT" });
  block(child, "nested", "affine:embed-linked-doc", [], { pageId: "unlinked" });
  block(child, "child-media", "affine:image", [], { sourceId: "child-image" });
  block(unrelated, "page", "affine:page", ["note"], { title: "Never publish" });
  block(unrelated, "note", "affine:note", ["p"]);
  block(unrelated, "p", "affine:paragraph", [], { text: "UNLINKED SECRET" });
  const write = async (id, doc, etag) =>
    owner(workspace + "/docs/" + id, {
      method: "PUT",
      bytes: serialise(doc),
      headers: etag ? { "If-Match": etag } : { "If-None-Match": "*" },
    });
  try {
    assert.equal((await owner(workspace, { method: "PUT" })).status, 204);
    for (const id of ["image", "child-image", "private-image"]) {
      assert.equal(
        (
          await owner(workspace + "/blobs/" + id, {
            method: "PUT",
            bytes: "PNG fixture",
            headers: { "Content-Type": "image/png" },
          })
        ).status,
        204,
      );
    }
    assert.equal(
      (
        await owner(workspace + "/blobs/document-file", {
          method: "PUT",
          bytes: "<script>attachment must not execute</script>",
          headers: { "Content-Type": "text/html" },
        })
      ).status,
      204,
    );
    assert.equal(
      (
        await owner(workspace + "/blobs/shared-pdf", {
          method: "PUT",
          bytes: "%PDF-1.7 fixture",
          headers: { "Content-Type": "application/pdf" },
        })
      ).status,
      204,
    );
    assert.equal((await write("live-test", directory)).status, 204);
    const uploaded = await write("root", main);
    assert.equal(uploaded.status, 204);
    assert.equal((await write("child", child)).status, 204);
    assert.equal((await write("unlinked", unrelated)).status, 204);
    const published = await owner(shared, {
      method: "PUT",
      json: { mode: "live", includeLinks: true, password },
    });
    assert.equal(published.status, 200);
    const grant = await published.json();
    assert.equal(grant.mode, "live");
    const url = "shared/" + grant.id;
    const access = { method: "POST", json: { password } };
    assert.deepEqual(await (await read(url)).json(), {
      passwordRequired: true,
    });
    assert.equal((await read(url + "/media/image")).status, 401);
    const first = await (await read(url, access)).json();
    assert.equal(first.canvas, undefined);
    assert.match(first.html, /第一版/);
    assert.doesNotMatch(first.html, /PRIVATE|UNLINKED/);
    assert.deepEqual(first.relatedIds, ["child"]);
    assert.equal(first.media[0].type, "image/*");
    assert.equal(first.widgets[0].views[0].rows[0].title, "首个活动");
    assert.equal((await read(url + "/media/document-file")).status, 401);
    const file = await read(url + "/media/document-file", access);
    assert.equal(file.status, 200);
    assert.equal(file.headers.get("Content-Type"), "application/octet-stream");
    assert.match(file.headers.get("Content-Disposition"), /^attachment/);
    assert.deepEqual(
      first.media.find((item) => item.id === "shared-pdf"),
      {
        id: "shared-pdf",
        name: "test.pdf",
        type: "application/pdf",
        preview: true,
      },
    );
    assert.equal((await read(url + "/media/shared-pdf")).status, 401);
    const pdf = await read(url + "/media/shared-pdf", access);
    assert.equal(pdf.status, 200);
    assert.equal(pdf.headers.get("Content-Type"), "application/octet-stream");
    assert.equal(pdf.headers.get("X-Affine-Blob-Type"), "application/pdf");
    assert.match(pdf.headers.get("Content-Disposition"), /^attachment/);
    assert.equal((await read(url + "/media/image", access)).status, 200);
    assert.equal(
      (await read(url + "/media/private-image", access)).status,
      404,
    );
    assert.equal(
      (await read(url + "/documents/~unlinked", access)).status,
      404,
    );
    const linked = await (await read(url + "/documents/~child", access)).json();
    assert.match(linked.html, /CHILD CONTENT/);
    assert.deepEqual(linked.relatedIds, []);
    assert.equal((await read(url + "/media/child-image", access)).status, 404);
    assert.equal(
      (await read(url + "/media/child-image?document=child", access)).status,
      200,
    );
    assert.equal(
      (await read(url + "/media/child-image?document=unlinked", access)).status,
      404,
    );

    const enabled = await owner(shared, {
      method: "PUT",
      json: { mode: "live", includeLinks: true, includeCanvas: true },
    });
    assert.equal(enabled.status, 200);
    assert.equal((await enabled.json()).id, grant.id);
    const canvas = await (await read(url, access)).json();
    assert.deepEqual(canvas.canvas, [{
      type: "shape", xywh: "[10,0,100,50]", shapeType: "rect",
      text: "OPEN DIAGRAM", filled: false,
    }]);
    assert.doesNotMatch(JSON.stringify(canvas), /PRIVATE CANVAS|SECRET/);
    assert.deepEqual(await (await read(url)).json(), { passwordRequired: true });
    const disabled = await owner(shared, {
      method: "PUT",
      json: { mode: "live", includeLinks: true, includeCanvas: false },
    });
    assert.equal(disabled.status, 200);
    assert.equal((await disabled.json()).id, grant.id);
    assert.equal((await (await read(url, access)).json()).canvas, undefined);

    text.delete(0, text.length);
    text.insert(0, "第二版 <script>不执行</script>");
    eventTitle.delete(0, eventTitle.length);
    eventTitle.insert(0, "改了日历，不重新发布");
    main.getMap("blocks").get("note").get("sys:children").delete(2, 1);
    assert.equal(
      (await write("root", main, uploaded.headers.get("ETag"))).status,
      204,
    );
    const latest = await (await read(url, access)).json();
    assert.match(latest.html, /第二版 &lt;script&gt;/);
    assert.doesNotMatch(latest.html, /第一版|<script>/);
    assert.equal(
      latest.widgets[0].views[0].rows[0].title,
      "改了日历，不重新发布",
    );
    assert.equal((await read(url + "/media/image", access)).status, 404);
    assert.equal((await owner(shared, { method: "DELETE" })).status, 200);
    assert.equal((await read(url, access)).status, 404);
  } finally {
    for (const doc of [directory, main, child, unrelated]) doc.destroy();
  }
}
