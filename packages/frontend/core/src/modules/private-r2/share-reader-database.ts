import type {
  DatabaseBlockModel,
  ViewBasicDataType,
} from '@blocksuite/affine/model';
import { type Store, Text } from '@blocksuite/affine/store';

type SharedValue = string | string[] | { date: number };
type PublicRow = {
  title: string;
  documentId?: string;
  values: SharedValue[];
  groups?: number[];
  startAt?: number;
  endAt?: number;
};
type PublicView = {
  mode: 'table' | 'kanban' | 'calendar' | 'unavailable';
  name: string;
  warning?: string;
  columns: { name: string }[];
  rows: PublicRow[];
  groups?: { id: number; title: string }[];
};
export type ReaderDatabase = {
  title: string;
  views: PublicView[];
  warning?: string;
};

const validDate = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  Math.abs(value) <= 8.64e15;

// Complex warnings/linked record actions stay in the sandboxed widget, where
// they already have correct visitor behaviour and permission-aware links.
export function canRenderNativeDatabase(
  value: object
): value is ReaderDatabase {
  const data = value as Partial<ReaderDatabase>;
  if (
    typeof data.title !== 'string' ||
    data.warning ||
    !data.views?.length ||
    !Array.isArray(data.views) ||
    data.views.length > 12
  )
    return false;
  let total = 0;
  return data.views.every(view => {
    if (
      !view ||
      typeof view.name !== 'string' ||
      view.warning ||
      !['table', 'kanban', 'calendar'].includes(view.mode) ||
      !Array.isArray(view.columns) ||
      view.columns.length > 35 ||
      !view.columns.every(column => typeof column?.name === 'string') ||
      !Array.isArray(view.rows) ||
      (!view.groups && view.mode === 'kanban') ||
      (view.groups &&
        (!Array.isArray(view.groups) ||
          view.groups.length > 100 ||
          !view.groups.every(
            group =>
              Number.isInteger(group?.id) && typeof group.title === 'string'
          )))
    )
      return false;
    total += view.rows.length;
    return (
      total <= 500 &&
      view.rows.every(
        row =>
          row &&
          !row.documentId &&
          typeof row.title === 'string' &&
          Array.isArray(row.values) &&
          row.values.length === view.columns.length &&
          row.values.every(
            item =>
              typeof item === 'string' ||
              (Array.isArray(item) &&
                item.every(part => typeof part === 'string')) ||
              (item &&
                typeof item === 'object' &&
                'date' in item &&
                validDate(item.date))
          ) &&
          (!row.groups ||
            (Array.isArray(row.groups) &&
              row.groups.every(Number.isInteger))) &&
          (view.mode !== 'calendar' ||
            (validDate(row.startAt) &&
              (row.endAt === undefined || validDate(row.endAt))))
      )
    );
  });
}

type NativeColumn = DatabaseBlockModel['props']['columns'][number];
type NativeCells = DatabaseBlockModel['props']['cells'];
const formatDate = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium' });
const cellText = (value: SharedValue) =>
  typeof value === 'string'
    ? value
    : Array.isArray(value)
      ? value.join('、')
      : formatDate.format(value.date);

export function addNativeReaderDatabase(
  store: Store,
  parent: string,
  database: ReaderDatabase
) {
  const id = store.addBlock(
    'affine:database',
    { title: new Text(database.title) },
    parent
  );
  const model = store.getModelById(id) as DatabaseBlockModel;
  const columns: NativeColumn[] = [];
  const views: ViewBasicDataType[] = [];
  const cells: NativeCells = {};
  const visibleFields = new Map<string, string[]>();
  const addColumn = (
    id: string,
    type: string,
    name: string,
    data: NativeColumn['data'] = {}
  ) => {
    columns.push({ id, type, name, data });
    return id;
  };

  database.views.forEach((view, index) => {
    const viewId = `view-${index}`;
    const membership = addColumn(`filter-${index}`, 'checkbox', view.name);
    const fields = view.columns.map(({ name }, field) =>
      addColumn(`field-${index}-${field}`, 'text', name)
    );
    visibleFields.set(viewId, fields);
    const groupColumn = view.groups?.length
      ? addColumn(`group-${index}`, 'multi-select', '分组', {
          options: view.groups.map(({ id, title }) => ({
            id: 'group-' + id,
            value: title,
            color: 'var(--affine-tag-blue)',
          })),
        })
      : undefined;
    const start =
      view.mode === 'calendar'
        ? addColumn(`start-${index}`, 'date', '开始')
        : undefined;
    const end =
      start && view.rows.some(row => row.endAt !== undefined)
        ? addColumn(`end-${index}`, 'date', '结束')
        : undefined;
    const groupRows = new Map<number, string[]>();

    for (const row of view.rows) {
      const rowId = store.addBlock(
        'affine:paragraph',
        { text: new Text(row.title) },
        id
      );
      const data: NativeCells[string] = {};
      const cell = (columnId: string, value: unknown) => {
        data[columnId] = { columnId, value };
      };
      cell(membership, true);
      fields.forEach((field, i) => cell(field, cellText(row.values[i])));
      if (start) cell(start, row.startAt);
      if (end) cell(end, row.endAt ?? row.startAt);
      if (groupColumn) {
        const groups = row.groups ?? [];
        cell(
          groupColumn,
          groups.map(group => 'group-' + group)
        );
        for (const group of groups) {
          const existing = groupRows.get(group) ?? [];
          existing.push(rowId);
          groupRows.set(group, existing);
        }
      }
      cells[rowId] = data;
    }
    const projectedView = {
      id: viewId,
      name: view.name,
      mode: view.mode,
      // Every row is created separately for its projected view. Never merge
      // cells of the original record across multiple publication scopes.
      filter: {
        type: 'group',
        op: 'and',
        conditions: [
          {
            type: 'filter',
            left: { type: 'ref', name: membership },
            function: 'isChecked',
            args: [],
          },
        ],
      },
      header: { titleColumn: 'title' },
      ...(groupColumn
        ? {
            groupBy: {
              type: 'groupBy',
              name: 'multi-select',
              columnId: groupColumn,
            },
            groupProperties: [
              ...(view.groups ?? []).map(group => ({
                key: 'group-' + group.id,
                manuallyCardSort: groupRows.get(group.id) ?? [],
              })),
              { key: 'Ungroups', hide: true, manuallyCardSort: [] },
            ],
          }
        : {}),
      ...(start
        ? {
            date: { startColumnId: start, endColumnId: end },
            card: { titleColumnId: 'title', visiblePropertyIds: fields },
            sources: { workspaceCalendar: { enabled: false } },
          }
        : {}),
    };
    views.push(projectedView);
  });
  store.updateBlock(model, {
    columns,
    cells,
    views: views.map(view => {
      const shown = visibleFields.get(view.id) ?? [];
      return {
        ...view,
        columns: [
          { id: 'title', width: 200 },
          ...shown.map(id => ({ id, width: 150 })),
          ...columns
            .filter(column => !shown.includes(column.id))
            .map(column => ({ id: column.id, width: 150, hide: true })),
        ],
      };
    }),
  });
}
