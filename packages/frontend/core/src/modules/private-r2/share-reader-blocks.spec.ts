// @vitest-environment happy-dom
import { expect, test } from 'vitest';

import { toReaderBlocks } from './share-reader-blocks';

test('creates native paragraphs, bold spans, callout and mathematical blocks', () => {
  expect(
    toReaderBlocks(
      '<h2>章节</h2><p><strong>加粗</strong></p>' +
        '<aside class="share-callout"><div>💡 提示</div><p>下一行</p></aside>' +
        '<div data-share-widget="math"></div>',
      [{ id: 'math', kind: 'math', latex: 'x^2' }]
    )
  ).toMatchObject([
    { kind: 'paragraph', type: 'h2', text: [{ insert: '章节' }] },
    {
      kind: 'paragraph',
      text: [{ insert: '加粗', attributes: { bold: true } }],
    },
    {
      kind: 'callout',
      icon: '💡',
      text: [{ insert: '提示' }],
      children: [{ kind: 'paragraph', text: [{ insert: '下一行' }] }],
    },
    { kind: 'math', latex: 'x^2' },
  ]);
});

test('keeps a permitted database and attachment in order without restoring untrusted markup', () => {
  const blocks = toReaderBlocks(
    '<h2>前</h2><div data-share-widget="db" onclick="bad()"></div>' +
      '<div data-share-media="image"></div><div data-share-media="private"></div><p>后</p>',
    [{ id: 'db', kind: 'database' }],
    [{ id: 'image', name: 'Image', type: 'image/png' }]
  );
  expect(blocks).toMatchObject([
    { kind: 'paragraph', type: 'h2' },
    {
      kind: 'embedded',
      html: '<div data-share-widget="db"></div><div data-share-media="image"></div>',
      mediaIds: ['image'],
    },
    { kind: 'paragraph', text: [{ insert: '后' }] },
  ]);
});

test('preserves the iframe fallback if there are no native blocks', () => {
  expect(
    toReaderBlocks('<div data-share-widget="db"></div>', [
      { id: 'db', kind: 'database' },
    ])
  ).toBeNull();
});

test('opens a projected database in the native renderer unless it needs private link actions', () => {
  const widget = {
    id: 'db',
    kind: 'database',
    title: '进度',
    views: [
      {
        mode: 'table',
        name: '本周',
        columns: [{ name: '状态' }],
        rows: [{ title: '任务 A', values: ['完成'] }],
      },
    ],
  };
  const html = '<p>正文</p><div data-share-widget="db"></div>';
  expect(toReaderBlocks(html, [widget])?.map(block => block.kind)).toEqual([
    'paragraph',
    'database',
  ]);
  const linked = {
    ...widget,
    views: widget.views.map(view => ({
      ...view,
      rows: view.rows.map(row => ({ ...row, documentId: 'granted' })),
    })),
  };
  expect(toReaderBlocks(html, [linked])?.map(block => block.kind)).toEqual([
    'paragraph',
    'embedded',
  ]);
});
