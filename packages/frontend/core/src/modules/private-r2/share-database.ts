import type { BlockSnapshot } from '@blocksuite/affine/store';

type View = {
  mode?: string;
  name?: string;
  date?: { startColumnId?: string };
  groupBy?: { columnId?: string };
  sources?: { workspaceCalendar?: { enabled?: boolean } };
  filter?: { conditions?: unknown[] };
  groupProperties?: Array<{ key?: string; hide?: boolean }>;
};
type Column = {
  id?: string;
  type?: string;
  name?: string;
  data?: { options?: Array<{ id?: string; value?: string }> };
};
type Cell = { value?: unknown };

export const databaseMarker = (id: string) =>
  `__AFFINE_SHARE_DB_${encodeURIComponent(id)}__`;

function richText(
  value: unknown,
  titles?: ReadonlyMap<string, string>
): string {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object') return '';
  const delta = (
    value as {
      delta?: Array<{
        insert?: unknown;
        attributes?: {
          reference?: { type?: string; pageId?: string; title?: string };
        };
      }>;
    }
  ).delta;
  return Array.isArray(delta)
    ? delta
        .map(item => {
          const ref = item.attributes?.reference;
          if (ref?.type === 'LinkedPage' && typeof ref.pageId === 'string')
            return safeText(ref.title) || titles?.get(ref.pageId) || '未命名';
          return typeof item.insert === 'string' ? item.insert : '';
        })
        .join('')
    : '';
}

/** Only a single pure linked-page title is safe to make into a document link. */
export function linkedRowDocumentId(row: BlockSnapshot): string | undefined {
  const text = row.props.text as
    | {
        delta?: Array<{
          insert?: unknown;
          attributes?: { reference?: { type?: string; pageId?: string } };
        }>;
      }
    | undefined;
  if (!Array.isArray(text?.delta)) return;
  let id: string | undefined;
  for (const item of text.delta) {
    const reference = item.attributes?.reference;
    if (
      reference?.type === 'LinkedPage' &&
      typeof reference.pageId === 'string' &&
      reference.pageId &&
      new TextEncoder().encode(reference.pageId).length <= 200 &&
      ![...reference.pageId].some(char => char.charCodeAt(0) < 32)
    ) {
      if (id) return;
      id = reference.pageId;
    } else if (item.insert) return;
  }
  return id;
}

function safeText(value: unknown): string {
  return typeof value === 'string' ? value.slice(0, 2000) : '';
}

/** Build an inert, read-only representation using only rows contained in the shared document. */
export function renderSharedDatabase(
  doc: Document,
  block: BlockSnapshot,
  titles?: ReadonlyMap<string, string>,
  onReference?: (id: string) => boolean
): HTMLElement | null {
  const views = Array.isArray(block.props.views)
    ? (block.props.views as View[])
    : [];
  const view = views[0];
  if (!view || !['calendar', 'kanban'].includes(view.mode ?? '')) return null;
  const columns = Array.isArray(block.props.columns)
    ? (block.props.columns as Column[])
    : [];
  const cells = (
    block.props.cells && typeof block.props.cells === 'object'
      ? block.props.cells
      : {}
  ) as Record<string, Record<string, Cell>>;
  const rows = block.children.slice(0, 500);
  const make = (tag: string, className?: string, text?: string) => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const root = make('section', 'share-db');
  const title = richText(block.props.title).trim();
  if (title) root.append(make('h3', 'share-db-title', title));
  root.append(
    make(
      'div',
      'share-db-view-name',
      safeText(view.name) ||
        (view.mode === 'calendar' ? '日历视图' : '看板视图')
    )
  );
  if (Array.isArray(view.filter?.conditions) && view.filter.conditions.length) {
    root.append(
      make(
        'p',
        'share-db-note',
        '此视图包含筛选条件，暂不展示记录，避免公开被筛选隐藏的内容。'
      )
    );
    return root;
  }
  const rowTitle = (row: BlockSnapshot) =>
    richText(row.props.text, titles).trim().slice(0, 500) || '未命名';

  const rowContent = (row: BlockSnapshot, className: string) => {
    const item = make('div', className);
    const id = linkedRowDocumentId(row);
    if (id && onReference?.(id)) {
      const button = doc.createElement('button');
      button.type = 'button';
      button.dataset.shareDoc = id;
      button.textContent = rowTitle(row);
      item.append(button);
    } else item.textContent = rowTitle(row);
    return item;
  };

  if (view.mode === 'calendar') {
    const now = new Date();
    const year = now.getFullYear(),
      month = now.getMonth();
    root.append(
      make('div', 'share-calendar-heading', `${year}年${month + 1}月`)
    );
    const grid = make('div', 'share-calendar-grid');
    for (const day of ['日', '一', '二', '三', '四', '五', '六'])
      grid.append(make('div', 'share-calendar-weekday', day));
    const first = new Date(year, month, 1).getDay();
    const count = new Date(year, month + 1, 0).getDate();
    const weeks = Math.ceil((first + count) / 7);
    const dateColumn = view.date?.startColumnId;
    for (let i = 0; i < weeks * 7; i++) {
      const date = i - first + 1;
      const cell = make('div', 'share-calendar-cell');
      if (date >= 1 && date <= count) {
        cell.append(make('span', 'share-calendar-date', String(date)));
        if (dateColumn)
          for (const row of rows) {
            const value = cells[row.id]?.[dateColumn]?.value;
            if (typeof value !== 'number' || !Number.isFinite(value)) continue;
            const day = new Date(value);
            if (
              day.getFullYear() === year &&
              day.getMonth() === month &&
              day.getDate() === date
            )
              cell.append(rowContent(row, 'share-calendar-event'));
          }
      }
      grid.append(cell);
    }
    root.append(grid);
  } else {
    const groupId = view.groupBy?.columnId;
    const groupColumn = columns.find(column => column.id === groupId);
    const options = Array.isArray(groupColumn?.data?.options)
      ? groupColumn.data.options
      : [];
    const groups = [
      { id: '', name: '未设置' },
      ...options
        .filter(option => typeof option.id === 'string')
        .slice(0, 50)
        .map(option => ({
          id: option.id as string,
          name: safeText(option.value) || '未命名',
        })),
    ];
    const board = make('div', 'share-board');
    for (const group of groups) {
      if (
        view.groupProperties?.some(
          property => property.key === (group.id || 'Ungroups') && property.hide
        )
      )
        continue;
      const column = make('div', 'share-board-column');
      const heading = make('div', 'share-board-heading');
      heading.append(make('span', 'share-board-label', group.name));
      column.append(heading);
      let count = 0;
      for (const row of rows) {
        const value = groupId ? cells[row.id]?.[groupId]?.value : undefined;
        const selected = Array.isArray(value)
          ? value
          : value == null
            ? []
            : [value];
        const known = selected.some(item =>
          groups.some(candidate => candidate.id && candidate.id === item)
        );
        if (group.id ? selected.includes(group.id) : !known) {
          const card = make('div', 'share-board-card');
          card.append(rowContent(row, 'share-board-title'));
          if (group.id)
            card.append(make('span', 'share-board-label', group.name));
          column.append(card);
          count++;
        }
      }
      heading.append(make('span', 'share-board-count', String(count)));
      board.append(column);
    }
    root.append(board);
  }
  if (block.children.length > rows.length)
    root.append(make('p', 'share-db-note', '只读预览最多展示前 500 条记录。'));
  return root;
}
