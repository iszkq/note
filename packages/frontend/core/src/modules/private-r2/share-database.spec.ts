// @vitest-environment happy-dom
import type { BlockSnapshot } from '@blocksuite/affine/store';
import { expect, test } from 'vitest';
import { databaseMarker } from './share-database';
import { sanitizeSharedHtml, sharedFrameDocument } from './share-document';
import { prepareInlineMediaSnapshot } from './share-snapshot';

const row = (id: string, title: string): BlockSnapshot => ({
  type: 'block',
  id,
  flavour: 'affine:paragraph',
  props: {
    type: 'text',
    text: { '$blocksuite:internal:text$': true, delta: [{ insert: title }] },
  },
  children: [],
});

test('shares a read-only calendar with its own dated rows and does not include other workspace events', () => {
  const today = new Date();
  const db: BlockSnapshot = {
    type: 'block',
    id: 'calendar',
    flavour: 'affine:database',
    props: {
      title: { delta: [{ insert: '日程' }] },
      views: [
        {
          mode: 'calendar',
          name: '日历',
          date: { startColumnId: 'date' },
          sources: { workspaceCalendar: { enabled: true } },
        },
      ],
      columns: [{ id: 'date', type: 'date', name: '日期' }],
      cells: { r1: { date: { value: today.getTime() } } },
    },
    children: [row('r1', '测试日程')],
  };
  const { blocks, databases } = prepareInlineMediaSnapshot(db);
  expect(blocks.flavour).toBe('affine:paragraph');
  const html = sanitizeSharedHtml(
    `<p>前</p><p>${databaseMarker('calendar')}</p><p>后</p>`,
    undefined,
    [],
    databases
  );
  expect(html).toContain('share-calendar-grid');
  expect(html).toContain('测试日程');
  expect(html).not.toContain('不包含工作区其他日程');
  expect(html).not.toContain('静态预览仅显示标题');
  const frame = sharedFrameDocument(html);
  expect(frame).toContain('share-calendar-grid');
  expect(frame.indexOf('前')).toBeLessThan(
    frame.indexOf('<div class="share-calendar-grid">')
  );
  expect(frame.indexOf('<div class="share-calendar-grid">')).toBeLessThan(
    frame.lastIndexOf('后')
  );
});

test('shares a static kanban with safe text and row details', () => {
  const db: BlockSnapshot = {
    type: 'block',
    id: 'board',
    flavour: 'affine:database',
    props: {
      title: { delta: [{ insert: '项目' }] },
      views: [
        { mode: 'kanban', name: '看板', groupBy: { columnId: 'status' } },
      ],
      columns: [
        {
          id: 'status',
          type: 'select',
          name: '状态',
          data: { options: [{ id: 'done', value: '完成' }] },
        },
      ],
      cells: { r1: { status: { value: 'done' } } },
    },
    children: [row('r1', '<script>alert(1)</script>')],
  };
  const { databases } = prepareInlineMediaSnapshot(db);
  const html = sanitizeSharedHtml(
    `<p>${databaseMarker('board')}</p>`,
    undefined,
    [],
    databases
  );
  expect(html).toContain('share-board');
  expect(html).toContain('完成');
  expect(html).not.toContain('静态预览仅显示标题');
  expect(html).not.toContain('<script>');
  expect(sharedFrameDocument(html)).toContain('share-board-card');
});

test('does not expose rows hidden by a filter', () => {
  const db: BlockSnapshot = {
    type: 'block',
    id: 'filtered',
    flavour: 'affine:database',
    props: {
      views: [
        { mode: 'kanban', filter: { conditions: [{ type: 'condition' }] } },
      ],
      columns: [],
      cells: {},
    },
    children: [row('r1', '不可公开的隐藏行')],
  };
  const { databases } = prepareInlineMediaSnapshot(db);
  const html = sanitizeSharedHtml(
    '<p>' + databaseMarker('filtered') + '</p>',
    undefined,
    [],
    databases
  );
  expect(html).toContain('暂不展示记录');
  expect(html).not.toContain('不可公开的隐藏行');
});

test('resolves linked document titles in calendar and kanban rows', () => {
  const linkedRow = row('linked', '');
  linkedRow.props.text = {
    '$blocksuite:internal:text$': true,
    delta: [
      {
        insert: ' ',
        attributes: { reference: { type: 'LinkedPage', pageId: 'target' } },
      },
    ],
  };
  const db: BlockSnapshot = {
    type: 'block',
    id: 'linked-board',
    flavour: 'affine:database',
    props: {
      views: [{ mode: 'kanban', groupBy: { columnId: 'status' } }],
      columns: [
        {
          id: 'status',
          type: 'select',
          data: { options: [{ id: 'todo', value: 'Todo' }] },
        },
      ],
      cells: { linked: { status: { value: 'todo' } } },
    },
    children: [linkedRow],
  };
  const { databases } = prepareInlineMediaSnapshot(db);
  const html = sanitizeSharedHtml(
    '<p>' + databaseMarker('linked-board') + '</p>',
    undefined,
    [],
    databases,
    new Map([['target', '真实标题']])
  );
  expect(html).toContain('真实标题');
  expect(html).toContain('share-board-label');
  expect(html).toContain('share-board-count');
  expect(html).not.toContain('未命名');
  db.props.views = [{ mode: 'calendar', date: { startColumnId: 'date' } }];
  db.props.cells = { linked: { date: { value: Date.now() } } };
  const calendar = prepareInlineMediaSnapshot(db);
  const calendarHtml = sanitizeSharedHtml(
    '<p>' + databaseMarker('linked-board') + '</p>',
    undefined,
    [],
    calendar.databases,
    new Map([['target', '真实标题']])
  );
  expect(calendarHtml).toContain('真实标题');
});
