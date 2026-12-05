import { renderShareMath } from "@affine/core/modules/private-r2/share-math";
import {
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";

type SharedValue = string | string[] | { date: number };
type Row = {
  title: string;
  documentId?: string;
  values: SharedValue[];
  groups?: number[];
  startAt?: number;
  endAt?: number;
};
type DatabaseView = {
  index: number;
  mode: "calendar" | "kanban" | "table" | "unavailable";
  name: string;
  warning?: string;
  columns: Array<{ name: string }>;
  rows: Row[];
  groups?: Array<{ id: number; title: string }>;
};
export type ShareWidget =
  | { id: string; kind: "math"; latex: string }
  | {
      id: string;
      kind: "database";
      title: string;
      views: DatabaseView[];
      warning?: string;
    };

const formatDate = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium" });
function Value({ value }: { value?: SharedValue }) {
  if (!value || (Array.isArray(value) && !value.length)) return "—";
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.join("、");
  const timestamp = new Date(value.date);
  return Number.isNaN(timestamp.getTime()) ? "—" : formatDate.format(timestamp);
}

function MathWidget({ latex }: { latex: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) renderShareMath(latex, ref.current);
  }, [latex]);
  return <div ref={ref} className="share-math" />;
}

type OpenOptions = {
  related: ReadonlySet<string>;
  onOpen: (id: string, trigger: HTMLButtonElement) => void;
};

export function PrivateShareWidget({
  widget,
  ...links
}: OpenOptions & { widget: ShareWidget }) {
  switch (widget.kind) {
    case "math":
      return <MathWidget latex={widget.latex} />;
    case "database":
      return <DatabaseWidget data={widget} {...links} />;
  }
}

function DatabaseWidget({
  data,
  ...links
}: OpenOptions & { data: Extract<ShareWidget, { kind: "database" }> }) {
  const [index, setIndex] = useState(0);
  const view = data.views[index] ?? data.views[0];
  return (
    <section className="share-native" aria-label={data.title}>
      <h2>{data.title}</h2>
      {data.views.length > 1 ? (
        <nav aria-label="数据库视图">
          {data.views.map((item, position) => (
            <button
              key={item.index}
              type="button"
              aria-pressed={item === view}
              onClick={() => setIndex(position)}
            >
              {item.name}
            </button>
          ))}
        </nav>
      ) : view ? (
        <h3>{view.name}</h3>
      ) : null}
      {data.warning && <p className="share-db-note">{data.warning}</p>}
      {view && <DatabaseContent key={view.index} view={view} {...links} />}
    </section>
  );
}

function DatabaseContent({
  view,
  related,
  onOpen,
}: OpenOptions & { view: DatabaseView }) {
  const [selected, setSelected] = useState<Row>();
  const panelId = useId();
  const panel = useRef<HTMLElement>(null);
  const previous = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (selected) panel.current?.focus();
  }, [selected]);
  const message = view.warning ? (
    <p className="share-db-note">{view.warning}</p>
  ) : null;
  const rowButton = (row: Row, className?: string) => (
    <button
      type="button"
      className={className}
      aria-pressed={selected === row}
      aria-controls={selected === row ? panelId : undefined}
      onClick={(event) => {
        previous.current = event.currentTarget;
        setSelected((current) => (current === row ? undefined : row));
      }}
    >
      {row.title}
    </button>
  );
  if (!view.rows.length)
    return message || <p className="share-db-note">没有可显示的记录。</p>;

  const groups = view.groups?.map((group) => ({
    ...group,
    rows: view.rows.flatMap((row, index) =>
      row.groups?.includes(group.id) ? [{ row, index }] : [],
    ),
  }));
  const table = (items: Array<{ row: Row; index: number }>) => (
    <table className="share-db-table">
      <thead>
        <tr>
          <th scope="col">记录</th>
          {view.columns.map((column, i) => (
            <th scope="col" key={i}>
              {column.name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {items.map(({ row, index }) => (
          <tr key={index}>
            <th scope="row">{rowButton(row)}</th>
            {row.values.map((value, i) => (
              <td key={i}>
                <Value value={value} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <>
      {message}
      {view.mode === "calendar" ? (
        <Calendar
          rows={view.rows}
          renderRow={(row) => rowButton(row, "share-calendar-event")}
        />
      ) : view.mode === "kanban" ? (
        <div className="share-board">
          {groups?.map((group) => (
            <section key={group.id} className="share-board-column">
              <h3>
                {group.title} <small>({group.rows.length})</small>
              </h3>
              {group.rows.map(({ row, index }) => (
                <div key={index}>{rowButton(row, "share-board-card")}</div>
              ))}
            </section>
          ))}
        </div>
      ) : (
        <div className="share-scroll">
          {groups
            ? groups.map((group) => (
                <details key={group.id} open>
                  <summary>
                    {group.title} ({group.rows.length})
                  </summary>
                  {table(group.rows)}
                </details>
              ))
            : table(view.rows.map((row, index) => ({ row, index })))}
        </div>
      )}
      {selected && (
        <section
          className="share-record"
          id={panelId}
          aria-label="只读记录详情"
          ref={panel}
          tabIndex={-1}
        >
          <h3>{selected.title}</h3>
          {selected.startAt !== undefined && (
            <p>
              <Value value={{ date: selected.startAt }} />
              {selected.endAt !== undefined && (
                <>
                  {" "}
                  – <Value value={{ date: selected.endAt }} />
                </>
              )}
            </p>
          )}
          {view.columns.length > 0 && (
            <dl>
              {view.columns.map((column, i) => (
                <RecordProperty
                  key={i}
                  name={column.name}
                  value={selected.values[i]}
                />
              ))}
            </dl>
          )}
          <nav aria-label="记录操作">
            {selected.documentId && related.has(selected.documentId) && (
              <button
                type="button"
                onClick={(event) => {
                  if (selected.documentId)
                    onOpen(selected.documentId, event.currentTarget);
                }}
              >
                打开关联文档
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSelected(undefined);
                previous.current?.focus();
              }}
            >
              关闭详情
            </button>
          </nav>
        </section>
      )}
    </>
  );
}

function RecordProperty({
  name,
  value,
}: {
  name: string;
  value?: SharedValue;
}) {
  return (
    <>
      <dt>{name}</dt>
      <dd>
        <Value value={value} />
      </dd>
    </>
  );
}

const monthFormat = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "long",
});
const dateKey = (date: Date) =>
  date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
const monthStart = (date: Date, offset = 0) => {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  result.setDate(1);
  result.setMonth(result.getMonth() + offset);
  return result;
};

function Calendar({
  rows,
  renderRow,
}: {
  rows: Row[];
  renderRow: (row: Row) => ReactNode;
}) {
  const [current, setCurrent] = useState(() => monthStart(new Date()));
  const year = current.getFullYear();
  const month = current.getMonth();
  const count = new Date(monthStart(current, 1).getTime() - 1).getDate();
  const first = current.getDay();
  const dates = useMemo(() => {
    const firstKey = dateKey(current);
    const lastKey = firstKey + count - 1;
    const map = Array.from({ length: count }, () => [] as Row[]);
    for (const row of rows) {
      if (row.startAt === undefined) continue;
      const start = Math.max(firstKey, dateKey(new Date(row.startAt)));
      const end = Math.min(
        lastKey,
        dateKey(new Date(row.endAt ?? row.startAt)),
      );
      for (let day = start; day <= end; day++) map[day - firstKey]?.push(row);
    }
    return map;
  }, [count, current, rows]);
  const months = useMemo(() => {
    const unique = new Map<number, Date>();
    for (const row of rows)
      if (row.startAt !== undefined) {
        const start = monthStart(new Date(row.startAt));
        if (!Number.isNaN(start.getTime())) unique.set(start.getTime(), start);
      }
    return [...unique].sort(([a], [b]) => a - b);
  }, [rows]);
  const changeMonth = (offset: number) => {
    const next = monthStart(current, offset);
    if (!Number.isNaN(next.getTime())) setCurrent(next);
  };
  return (
    <>
      <nav aria-label="日历月份">
        <button type="button" onClick={() => changeMonth(-1)}>
          上个月
        </button>
        <strong aria-live="polite">{monthFormat.format(current)}</strong>
        <button type="button" onClick={() => changeMonth(1)}>
          下个月
        </button>
        <button
          type="button"
          onClick={() => setCurrent(monthStart(new Date()))}
        >
          回到本月
        </button>
        <select
          aria-label="跳到有记录的月份"
          value={
            months.some(([key]) => key === current.getTime())
              ? current.getTime()
              : ""
          }
          onChange={(event) => {
            if (event.currentTarget.value)
              setCurrent(new Date(Number(event.currentTarget.value)));
          }}
        >
          <option value="">跳到有记录的月份</option>
          {months.map(([time, date]) => (
            <option key={time} value={time}>
              {monthFormat.format(date)}
            </option>
          ))}
        </select>
      </nav>
      <div className="share-scroll">
        <div
          className="share-calendar-grid"
          aria-label={`${year} 年 ${month + 1} 月日历`}
        >
          {["日", "一", "二", "三", "四", "五", "六"].map((day) => (
            <div className="share-calendar-weekday" key={day}>
              {day}
            </div>
          ))}
          {Array.from(
            { length: Math.ceil((first + count) / 7) * 7 },
            (_, i) => {
              const day = i - first + 1;
              const events = dates[day - 1];
              return (
                <div className="share-calendar-cell" key={i}>
                  {events && (
                    <>
                      <span className="share-calendar-date">{day}</span>
                      {events.slice(0, 4).map((row, idx) => (
                        <div key={idx}>{renderRow(row)}</div>
                      ))}
                      {events.length > 4 && (
                        <details>
                          <summary>还有 {events.length - 4} 条</summary>
                          {events.slice(4).map((row, idx) => (
                            <div key={idx}>{renderRow(row)}</div>
                          ))}
                        </details>
                      )}
                    </>
                  )}
                </div>
              );
            },
          )}
        </div>
      </div>
    </>
  );
}
