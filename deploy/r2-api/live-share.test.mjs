import assert from "node:assert/strict";
import test from "node:test";
import { Doc, encodeStateAsUpdate, Map as YMap, Text } from "yjs";

import { projectLivePage } from "./live-share.mjs";
import { all, filter, native } from "./live-share.test-support.mjs";

const linkedText = (id) => {
  const text = new Text();
  text.insert(0, " ", { reference: { type: "LinkedPage", pageId: id } });
  return text;
};

test("projects database views server-side without hidden data, IDs or unapproved links", () => {
  const doc = new Doc();
  const block = (id, flavour, children, props) =>
    doc
      .getMap("blocks")
      .set(
        id,
        new YMap([
          ["sys:id", id],
          ["sys:flavour", "affine:" + flavour],
          ["sys:children", native(children)],
          ...Object.entries(props ?? {}).map(([key, value]) => [
            "prop:" + key,
            native(value),
          ]),
        ]),
      );
  const directory = new Map(
    ["visible-ref", "hidden-ref"].map((id) => [id, { title: id }]),
  );
  const start = Date.UTC(2026, 11, 5),
    end = Date.UTC(2026, 11, 7);
  try {
    const permit = filter("flag", "isChecked");
    const columns = [
      {
        id: "status",
        name: "状态",
        type: "select",
        data: {
          options: [
            { id: "open", value: "进行中" },
            { id: "secret-group", value: "不公开的组名" },
          ],
        },
      },
      { id: "flag", name: "私有标记", type: "checkbox" },
      { id: "private", name: "隐藏字段", type: "text" },
      { id: "start", name: "开始", type: "date" },
      { id: "end", name: "结束", type: "date" },
    ];
    const hidden = [
      { id: "private", hide: true },
      { id: "flag", hide: true },
    ];
    const views = [
      {
        mode: "kanban",
        columns: hidden,
        groupBy: { columnId: "status", name: "select" },
        groupProperties: [{ key: "secret-group", hide: true }],
        filter: all(permit),
      },
      {
        mode: "calendar",
        columns: hidden,
        date: { startColumnId: "start", endColumnId: "end" },
        card: { visiblePropertyIds: ["status"] },
        sources: {
          workspaceCalendar: {
            enabled: true,
            subscriptionIds: ["SECRET SUBSCRIPTION"],
          },
        },
        filter: all(permit, filter("status", "isOneOf", ["open"])),
      },
      {
        mode: "table",
        columns: [...hidden, { id: "title", hide: true }],
        filter: all(permit, filter("status", "isOneOf", ["open"])),
      },
      {
        mode: "table",
        name: "未知筛选",
        filter: {
          type: "group",
          op: "or",
          conditions: [permit, filter("status", "unknownExtension")],
        },
      },
      {
        mode: "table",
        name: "关联标题筛选",
        filter: all(permit, filter("title", "doesNoContains", "hidden-ref")),
      },
    ];
    const makeRow = (status, flag) => ({
      status: { value: status },
      flag: { value: flag },
      start: { value: start },
      end: { value: end },
      private: { value: "SECRET CELL" },
    });
    block("page", "page", ["note"]);
    block("note", "note", ["db", "callout", "math", "html", "query"]);
    block("db", "database", ["visible", "filtered", "group-hidden"], {
      title: new Text("公开数据库"),
      views,
      columns,
      cells: {
        visible: makeRow("open", true),
        filtered: makeRow("open", false),
        "group-hidden": makeRow("secret-group", true),
      },
    });
    block("visible", "paragraph", [], { text: linkedText("visible-ref") });
    block("filtered", "paragraph", [], { text: new Text("FILTERED SECRET") });
    block("group-hidden", "paragraph", [], { text: linkedText("hidden-ref") });
    block("callout", "callout", [], {
      text: new Text("提示卡"),
      icon: { type: "emoji", unicode: "💡" },
    });
    block("math", "latex", [], { latex: "\\frac{1}{2}" });
    block("html", "embed-html", [], {
      html: "<script>RAW PRIVATE HTML</script>",
    });
    block("query", "data-view", [], {
      cells: { private: "CROSS DOC PRIVATE" },
    });
    const source = encodeStateAsUpdate(doc);
    const shared = projectLivePage(source, { directory });
    assert.match(shared.html, /提示卡/);
    assert.deepEqual(shared.links, ["visible-ref"]);
    const [database, math] = shared.widgets;
    assert.equal(math.kind, "math");
    assert.equal(database.kind, "database");
    const [board, calendar, table, invalid, linkedFilter] = database.views;
    assert.deepEqual(
      board.rows.map((row) => row.title),
      ["visible-ref"],
    );
    assert.deepEqual(
      board.groups.map((group) => group.title),
      ["未设置", "进行中"],
    );
    assert.deepEqual(calendar.rows[0].values, [["进行中"]]);
    assert.equal(calendar.rows[0].startAt, start);
    assert.equal(calendar.rows[0].endAt, end);
    assert.equal(table.rows[0].title, "记录");
    assert.equal(table.rows[0].documentId, undefined);
    assert.deepEqual(invalid.rows, []);
    assert.deepEqual(linkedFilter.rows, []);
    assert.match(invalid.warning, /不支持的筛选/);
    assert.doesNotMatch(
      JSON.stringify(shared),
      /SECRET|RAW PRIVATE HTML|CROSS DOC PRIVATE|hidden-ref|隐藏字段|私有标记|不公开的组名|secret-group/,
    );
    const denied = projectLivePage(source, {
      directory,
      allowedLinks: new Set(),
    });
    assert.deepEqual(denied.links, []);
    assert.equal(denied.widgets[0].views[0].rows[0].documentId, undefined);
    assert.doesNotMatch(JSON.stringify(denied), /visible-ref/);
  } finally {
    doc.destroy();
  }
});
