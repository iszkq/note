import { Array as YArray, Map as YMap, Text } from "yjs";

export const list = (value) =>
  value instanceof YArray ? value.toArray() : Array.isArray(value) ? value : [];
export const read = (value, key) =>
  value instanceof YMap
    ? value.get(key)
    : value && Object.hasOwn(value, key)
      ? value[key]
      : undefined;

const isList = (value) => value instanceof YArray || Array.isArray(value);
const str = (value, size = 500) =>
  typeof value === "string" ? value.slice(0, size) : "";
const num = (value) => typeof value === "number" && Number.isFinite(value);
const date = (value) => num(value) && Math.abs(value) <= 8.64e15;
const isStrings = (value) =>
  Array.isArray(value) && value.every((v) => typeof v === "string");
const noArg = (fn) => [0, fn];
const withArg = (validate, fn) => [1, fn, validate];
const lower = (value) => (value ?? "").toLowerCase();
const types = {
  string: new Map([
    [
      "contains",
      withArg(
        (v) => typeof v === "string",
        (a, b) => lower(a).includes(lower(b)),
      ),
    ],
    [
      "doesNoContains",
      withArg(
        (v) => typeof v === "string",
        (a, b) => !lower(a).includes(lower(b)),
      ),
    ],
    [
      "startsWith",
      withArg(
        (v) => typeof v === "string",
        (a, b) => lower(a).startsWith(lower(b)),
      ),
    ],
    [
      "endsWith",
      withArg(
        (v) => typeof v === "string",
        (a, b) => lower(a).endsWith(lower(b)),
      ),
    ],
    [
      "is",
      withArg(
        (v) => typeof v === "string",
        (a, b) => lower(a) === lower(b),
      ),
    ],
    [
      "isNot",
      withArg(
        (v) => typeof v === "string",
        (a, b) => lower(a) !== lower(b),
      ),
    ],
  ]),
  number: new Map(
    Object.entries({
      equal: (a, b) => a === b,
      notEqual: (a, b) => a !== b,
      greatThan: (a, b) => a > b,
      lessThan: (a, b) => a < b,
      greatThanOrEqual: (a, b) => a >= b,
      lessThanOrEqual: (a, b) => a <= b,
    }).map(([op, fn]) => [op, withArg(num, (a, b) => num(a) && fn(a, b))]),
  ),
  date: new Map([
    ["before", withArg(date, (a, b) => date(a) && a < b)],
    ["after", withArg(date, (a, b) => date(a) && a > b)],
  ]),
  boolean: new Map([
    ["isChecked", noArg((v) => !!v)],
    ["isUnchecked", noArg((v) => !v)],
  ]),
  select: new Map([
    ["isOneOf", withArg(isStrings, (a, b) => !b.length || b.includes(a))],
    ["isNotOneOf", withArg(isStrings, (a, b) => !b.includes(a))],
  ]),
  multi: new Map([
    [
      "containsOneOf",
      withArg(isStrings, (a, b) => !b.length || b.some((v) => a?.includes(v))),
    ],
    [
      "doesNotContainOneOf",
      withArg(isStrings, (a, b) => b.every((v) => !a?.includes(v))),
    ],
    [
      "containsAll",
      withArg(isStrings, (a, b) => b.every((v) => a?.includes(v))),
    ],
    [
      "doesNotContainAll",
      withArg(
        isStrings,
        (a, b) => !!b.length && !b.every((v) => a?.includes(v)),
      ),
    ],
  ]),
};
const empty = (value) =>
  value == null || value === "" || (Array.isArray(value) && !value.length);
const emptyFilters = new Map([
  ["isEmpty", noArg(empty)],
  ["isNotEmpty", noArg((v) => !empty(v))],
]);

// Mirror the supported editor filter operators, but never the editor's
// "unknown = true" fallback. Compile the *entire* expression before reading
// any rows, including OR branches and filters on hidden columns.
function compileFilter(filter, columns, fields) {
  if (filter === undefined) return () => true;
  let work = 0;
  const compile = (node, depth) => {
    if (++work > 100 || depth > 12) return;
    const type = read(node, "type");
    if (type === "group") {
      const op = read(node, "op");
      const conditions = read(node, "conditions");
      if (!isList(conditions) || (op !== "and" && op !== "or")) return;
      const children = list(conditions);
      if (children.length > 100) return;
      const checks = children.map((child) => compile(child, depth + 1));
      if (checks.some((check) => !check)) return;
      return op === "and"
        ? (get) => checks.every((fn) => fn(get))
        : (get) => checks.some((fn) => fn(get));
    }
    const ref = read(node, "left");
    const id = read(ref, "name");
    const column = columns.get(id);
    if (type !== "filter" || read(ref, "type") !== "ref" || !column?.kind)
      return;
    fields.add(id);
    const name = read(node, "function");
    const config = types[column.kind]?.get(name) ?? emptyFilters.get(name);
    const args = read(node, "args");
    if (!config || !isList(args) || list(args).length !== config[0]) return;
    const [, test, validate] = config;
    if (!validate) return (get) => test(get(id));
    const arg = list(args)[0];
    let value = read(arg, "value");
    if (value instanceof YArray) value = list(value);
    if (read(arg, "type") !== "literal" || !validate(value)) return;
    return (get) => test(get(id), value);
  };
  if (
    read(filter, "type") === "group" &&
    isList(read(filter, "conditions")) &&
    !list(read(filter, "conditions")).length &&
    ["and", "or"].includes(read(filter, "op"))
  )
    return () => true; // the editor bypasses an empty root group
  return compile(filter, 0);
}

const columnKinds = new Map(
  Object.entries({
    title: "string",
    "rich-text": "string",
    text: "string",
    number: "number",
    progress: "number",
    checkbox: "boolean",
    date: "date",
    select: "select",
    link: "string",
    "multi-select": "multi",
  }),
);

function plain(value, max) {
  return str(value instanceof Text ? value.toString() : value, max);
}

function renderCell(value, column, hidden = new Set()) {
  if (value == null) return "";
  if (column.kind === "date") return { date: value };
  if (column.kind === "select" || column.kind === "multi")
    return (Array.isArray(value) ? value : [value])
      .slice(0, 20)
      .filter((id) => !hidden.has(id))
      .map((id) => column.options.get(id))
      .filter(Boolean);
  if (column.kind === "boolean") return value ? "☑" : "☐";
  if (column.type === "progress") return value + "%";
  return typeof value === "number" ? String(value) : str(value, 500);
}

function rawCell(value, column) {
  switch (column.kind) {
    case "string":
      return typeof value === "string"
        ? value
        : value instanceof Text
          ? value.toString()
          : "";
    case "number":
      return num(value) ? value : column.type === "progress" ? 0 : undefined;
    case "date":
      return date(value) ? value : undefined;
    case "select":
      return typeof value === "string" ? value : undefined;
    case "multi":
      return isList(value) && isStrings(list(value)) ? list(value) : [];
    case "boolean":
      return value === true;
  }
}

export function projectDatabase({ get, rowIds, row, link, label, notice }) {
  const stored = list(get("views"));
  const storedColumns = list(get("columns"));
  const title = label(plain(get("title"), 300) || "数据库");
  if (storedColumns.length > 150 || rowIds.length > 600 || stored.length > 16)
    return {
      title,
      views: [],
      warning: "数据库超过实时分享上限，未公开记录。",
    };
  const columns = new Map([
    ["title", { id: "title", name: "标题", type: "title", kind: "string" }],
  ]);
  for (const property of storedColumns) {
    const id = read(property, "id"),
      type = read(property, "type");
    if (typeof id !== "string" || id === "title") continue;
    const options = new Map();
    for (const option of list(read(read(property, "data"), "options")).slice(
      0,
      250,
    )) {
      const key = read(option, "id");
      if (typeof key === "string")
        options.set(key, str(read(option, "value"), 100) || "未命名");
    }
    columns.set(id, {
      id,
      type,
      kind: columnKinds.get(type),
      name: str(read(property, "name"), 100),
      options,
    });
  }
  const cells = get("cells");
  const results = [];
  const views = stored.length ? stored : [{ mode: "table", columns: [] }];
  for (const [index, view] of views.entries()) {
    const mode = read(view, "mode");
    const name = label(
      str(read(view, "name"), 100) ||
        { table: "表格", calendar: "日历", kanban: "看板" }[mode] ||
        "未知视图",
    );
    const result = { index, mode, name, columns: [], rows: [] };
    results.push(result);
    const skip = (warning) => {
      result.warning = warning;
      notice(warning);
    };
    if (!["table", "kanban", "calendar"].includes(mode)) {
      result.mode = "unavailable";
      skip("这种数据库视图暂不支持实时分享，未公开记录。");
      continue;
    }
    const fields = new Set();
    const check = compileFilter(read(view, "filter"), columns, fields);
    if (!check) {
      skip("此视图包含暂不支持的筛选条件，未公开该视图的记录。");
      continue;
    }
    const config = read(view, "columns");
    const card = read(view, "card");
    const dateConfig = read(view, "date");
    const group = read(view, "groupBy");
    const grouping = read(group, "columnId");
    const groupColumn = columns.get(grouping);
    const method =
      read(group, "name") ||
      (groupColumn?.kind === "multi" ? "multi-select" : groupColumn?.kind);
    const groupProps = read(view, "groupProperties");
    if (
      (config !== undefined && !isList(config)) ||
      (groupProps !== undefined && !isList(groupProps))
    ) {
      skip("视图设置无法安全读取，未公开记录。");
      continue;
    }
    if (
      (mode === "kanban" && !group) ||
      (group &&
        !(
          (groupColumn?.kind === "select" && method === "select") ||
          (groupColumn?.kind === "multi" && method === "multi-select") ||
          (groupColumn?.kind === "boolean" && method === "boolean") ||
          (groupColumn?.kind === "number" && method === "number")
        )) ||
      (!group && list(groupProps).some((item) => read(item, "hide")))
    ) {
      skip("此视图的分组方式暂不支持实时分享，未公开记录。");
      continue;
    }
    const order = new Map(list(groupProps).map((p, i) => [read(p, "key"), i]));
    const hiddenGroups = new Set(
      list(groupProps)
        .filter((p) => read(p, "hide"))
        .map((p) => read(p, "key")),
    );
    const viewConfig = list(config);
    const hidden = new Set(
      viewConfig.filter((c) => read(c, "hide")).map((c) => read(c, "id")),
    );
    const columnOrder = viewConfig.map((c) => read(c, "id"));
    const visibleIds =
      mode === "calendar"
        ? list(read(card, "visiblePropertyIds"))
        : [...new Set([...columnOrder, ...columns.keys()])];
    const allowed = [...new Set(visibleIds)].filter(
      (id) => columns.has(id) && !hidden.has(id),
    );
    const visible = allowed.filter((id) => columns.get(id).kind).slice(0, 35);
    if (allowed.some((id) => !columns.get(id).kind))
      skip("部分扩展字段未包含在实时分享中。");
    if (allowed.length > 35) skip("此视图只展示前 35 个可用字段。");
    const titleId =
      mode === "calendar"
        ? (read(card, "titleColumnId") ?? "title")
        : (read(read(view, "header"), "titleColumn") ?? "title");
    const start = read(dateConfig, "startColumnId");
    const end = read(dateConfig, "endColumnId");
    if (mode === "calendar") {
      if (read(read(read(view, "sources"), "workspaceCalendar"), "enabled"))
        skip("仅分享此数据库的记录，不读取工作区订阅日历。");
      if (
        columns.get(start)?.kind !== "date" ||
        hidden.has(start) ||
        (end && (columns.get(end)?.kind !== "date" || hidden.has(end)))
      ) {
        skip("未配置可公开的日历日期字段，未公开记录。");
        continue;
      }
    }
    const groups = new Map();
    const addGroup = (key, title) => {
      if (!hiddenGroups.has(key) && !groups.has(key))
        groups.set(key, { key, title });
    };
    if (group) {
      if (["select", "multi"].includes(groupColumn.kind)) {
        addGroup("Ungroups", "未设置");
        for (const [key, name] of groupColumn.options)
          if (key !== "Ungroups")
            addGroup(key, hidden.has(grouping) ? "分组" : name);
      } else if (groupColumn.kind === "boolean") {
        addGroup("true", hidden.has(grouping) ? "分组" : "已勾选");
        addGroup("false", hidden.has(grouping) ? "分组" : "未勾选");
      } else addGroup("Ungroups", "未设置");
    }
    const candidates = [];
    for (const rowId of new Set(rowIds)) {
      const record = row(rowId);
      if (!record) continue;
      const raw = read(cells, rowId);
      const rawValue = (id) =>
        columns.get(id).type === "title"
          ? record.text
          : read(read(raw, id), "value");
      const memo = new Map();
      const getValue = (id) => {
        if (!memo.has(id)) memo.set(id, rawCell(rawValue(id), columns.get(id)));
        return memo.get(id);
      };
      // The editor resolves linked-text titles in the private workspace before
      // filtering. Do not guess a hidden linked title or bypass its filter.
      if (
        [...fields].some((id) => {
          const value = rawValue(id);
          return (
            value instanceof Text &&
            value
              .toDelta()
              .some(
                (delta) => delta.attributes?.reference?.type === "LinkedPage",
              )
          );
        })
      ) {
        skip("依赖关联文档标题筛选的记录未公开。");
        continue;
      }
      if (!check(getValue)) continue;
      const startAt = mode === "calendar" ? getValue(start) : undefined;
      if (mode === "calendar" && !date(startAt)) continue;
      const endAt = end ? getValue(end) : undefined;
      let keys;
      if (group) {
        const value = getValue(grouping);
        if (groupColumn.kind === "boolean") keys = [String(value)];
        else if (groupColumn.kind === "number") {
          const bucket = num(value) ? Math.floor(value / 10) : undefined;
          const key = bucket === undefined ? "Ungroups" : "g:" + bucket;
          if (bucket !== undefined)
            addGroup(
              key,
              hidden.has(grouping)
                ? "分组"
                : `${bucket * 10} – ${bucket * 10 + 9}`,
            );
          keys = [key];
        } else
          keys = Array.isArray(value)
            ? value.length
              ? value
              : ["Ungroups"]
            : [value ?? "Ungroups"];
        keys = [...new Set(keys)].filter((key) => groups.has(key));
        if (!keys.length) continue;
      }
      candidates.push({ getValue, record, keys, rowId, startAt, endAt });
    }
    if (!candidates.length) continue;
    result.columns = visible.map((id) => ({
      name: label(columns.get(id).name || "字段"),
    }));
    const sort = read(view, "sort");
    const manual = new Map(
      list(read(sort, "manuallySort")).map((id, i) => [id, i]),
    );
    const sorts = list(read(sort, "sortBy"))
      .slice(0, 16)
      .flatMap((rule) => {
        const id = read(read(rule, "ref"), "name");
        return columns.get(id)?.kind
          ? [{ id, desc: read(rule, "desc") === true }]
          : [];
      });
    candidates.sort((a, b) => {
      for (const { id, desc } of sorts) {
        const left = a.getValue(id),
          right = b.getValue(id);
        const value =
          left == null
            ? right == null
              ? 0
              : 1
            : right == null
              ? -1
              : typeof left === "number" && typeof right === "number"
                ? Math.sign(left - right)
                : String(left).localeCompare(String(right));
        if (value) return desc ? -value : value;
      }
      return (
        (manual.get(a.rowId) ?? Infinity) - (manual.get(b.rowId) ?? Infinity)
      );
    });
    const used = new Set(
      candidates.flatMap((candidate) => candidate.keys ?? []),
    );
    const groupIndexes = new Map();
    if (group)
      result.groups = [...groups.values()]
        .filter((item) => !read(group, "hideEmpty") || used.has(item.key))
        .sort(
          (a, b) =>
            (order.get(a.key) ?? Infinity) - (order.get(b.key) ?? Infinity),
        )
        .map(({ key, title }, id) => {
          groupIndexes.set(key, id);
          return { id, title: label(title) };
        });
    const safeTitle =
      !hidden.has(titleId) && columns.get(titleId)?.kind === "string";
    for (const { getValue, record, keys, startAt, endAt } of candidates) {
      // Only the projected title can grant an associated page. Do not scan
      // row children, filtered-out rows, or hidden column references.
      const canLink = safeTitle && columns.get(titleId)?.type === "title";
      const visibleTitle = safeTitle ? str(getValue(titleId)).trim() : "";
      const assoc =
        canLink && record.reference ? link(record.reference) : undefined;
      result.rows.push({
        title: label(
          visibleTitle.replaceAll("\ufffc", "").trim() ||
            assoc?.title ||
            "记录",
        ),
        ...(assoc ? { documentId: assoc.id } : {}),
        values: visible.map((id) => {
          const column = columns.get(id);
          const value =
            column.type === "title"
              ? str(getValue(id)).replaceAll("\ufffc", "")
              : renderCell(
                  getValue(id),
                  column,
                  id === grouping ? hiddenGroups : undefined,
                );
          return typeof value === "string"
            ? label(value)
            : Array.isArray(value)
              ? value.map(label)
              : value;
        }),
        ...(keys ? { groups: keys.map((key) => groupIndexes.get(key)) } : {}),
        ...(date(startAt) ? { startAt } : {}),
        ...(date(endAt) && endAt >= startAt ? { endAt } : {}),
      });
    }
  }
  return { title, views: results };
}
