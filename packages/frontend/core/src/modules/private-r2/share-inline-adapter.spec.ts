// @vitest-environment happy-dom
import { HtmlAdapter } from '@blocksuite/affine/shared/adapters';
import { DefaultTheme, NoteDisplayMode } from '@blocksuite/affine/model';
import type { BlockSnapshot } from '@blocksuite/affine/store';
import { expect, test } from 'vitest';
import { createJob } from '../../../../../../blocksuite/affine/all/src/__tests__/utils/create-job';
import { getProvider } from '../../../../../../blocksuite/affine/all/src/__tests__/utils/get-provider';
import { sanitizeSharedHtml } from './share-document';
import { prepareInlineMediaSnapshot } from './share-snapshot';

const paragraph = (id: string, text: string): BlockSnapshot => ({
  type: 'block',
  id,
  flavour: 'affine:paragraph',
  props: {
    type: 'text',
    text: { '$blocksuite:internal:text$': true, delta: [{ insert: text }] },
  },
  children: [],
});

test('real HTML adapter keeps a media placeholder between its neighboring paragraphs', async () => {
  const root: BlockSnapshot = {
    type: 'block',
    id: 'root',
    flavour: 'affine:page',
    props: { title: { '$blocksuite:internal:text$': true, delta: [] } },
    children: [
      {
        type: 'block',
        id: 'note',
        flavour: 'affine:note',
        props: {
          xywh: '[0,0,800,95]',
          background: DefaultTheme.noteBackgrounColor,
          index: 'a0',
          hidden: false,
          displayMode: NoteDisplayMode.DocAndEdgeless,
        },
        children: [
          paragraph('before', '前'),
          {
            type: 'block',
            id: 'video',
            flavour: 'affine:attachment',
            props: { sourceId: 'v1', name: 'video.mp4', type: 'video/mp4' },
            children: [],
          },
          paragraph('after', '后'),
        ],
      },
    ],
  };
  const { blocks, media } = prepareInlineMediaSnapshot(root);
  const output = await new HtmlAdapter(
    createJob(),
    getProvider()
  ).fromBlockSnapshot({ snapshot: blocks });
  const html = sanitizeSharedHtml(output.file, undefined, media);
  expect(html.indexOf('前')).toBeLessThan(
    html.indexOf('data-share-media="v1"')
  );
  expect(html.indexOf('data-share-media="v1"')).toBeLessThan(
    html.indexOf('后')
  );
});

test('real HTML adapter retains calendar and kanban previews in their original order', async () => {
  const root: BlockSnapshot = {
    type: 'block',
    id: 'root2',
    flavour: 'affine:page',
    props: { title: { '$blocksuite:internal:text$': true, delta: [] } },
    children: [
      {
        type: 'block',
        id: 'note2',
        flavour: 'affine:note',
        props: {
          xywh: '[0,0,800,95]',
          background: DefaultTheme.noteBackgrounColor,
          index: 'a0',
          hidden: false,
          displayMode: NoteDisplayMode.DocAndEdgeless,
        },
        children: [
          paragraph('p1', 'before'),
          {
            type: 'block',
            id: 'calendar',
            flavour: 'affine:database',
            props: {
              title: { delta: [] },
              views: [{ mode: 'calendar', name: '日历' }],
              columns: [],
              cells: {},
            },
            children: [],
          },
          {
            type: 'block',
            id: 'board',
            flavour: 'affine:database',
            props: {
              title: { delta: [] },
              views: [{ mode: 'kanban', name: '看板' }],
              columns: [],
              cells: {},
            },
            children: [],
          },
          paragraph('p2', 'after'),
        ],
      },
    ],
  };
  const { blocks, media, databases } = prepareInlineMediaSnapshot(root);
  const output = await new HtmlAdapter(
    createJob(),
    getProvider()
  ).fromBlockSnapshot({ snapshot: blocks });
  const html = sanitizeSharedHtml(output.file, undefined, media, databases);
  expect(html.indexOf('before')).toBeLessThan(
    html.indexOf('class="share-calendar-grid"')
  );
  expect(html.indexOf('class="share-calendar-grid"')).toBeLessThan(
    html.indexOf('class="share-board"')
  );
  expect(html.indexOf('class="share-board"')).toBeLessThan(
    html.indexOf('after')
  );
});

test('exports inline references, linked-document cards and visible database rows as open controls', async () => {
  const job = createJob();
  const base = 'https://share-doc.invalid/test-token';
  job.adapterConfigs.set('docLinkBaseUrl', base);
  job.adapterConfigs.set('title:target', '参考文档');
  const inline = paragraph('reference', '');
  inline.props.text = {
    '$blocksuite:internal:text$': true,
    delta: [
      { insert: '前 ' },
      {
        insert: ' ',
        attributes: { reference: { type: 'LinkedPage', pageId: 'target' } },
      },
    ],
  };
  const row = paragraph('r', '');
  row.props.text = {
    '$blocksuite:internal:text$': true,
    delta: [
      {
        insert: ' ',
        attributes: { reference: { type: 'LinkedPage', pageId: 'target' } },
      },
    ],
  };
  const root: BlockSnapshot = {
    type: 'block',
    id: 'note',
    flavour: 'affine:note',
    props: {
      xywh: '[0,0,800,95]',
      background: DefaultTheme.noteBackgrounColor,
      index: 'a0',
      hidden: false,
      displayMode: NoteDisplayMode.DocAndEdgeless,
    },
    children: [
      inline,
      {
        type: 'block',
        id: 'card',
        flavour: 'affine:embed-linked-doc',
        props: { pageId: 'target' },
        children: [],
      },
      {
        type: 'block',
        id: 'board',
        flavour: 'affine:database',
        props: { views: [{ mode: 'kanban' }], columns: [], cells: {} },
        children: [row],
      },
    ],
  };
  const allowed = new Set(['target']);
  const found = new Set<string>();
  const { blocks, databases } = prepareInlineMediaSnapshot(root, allowed);
  const output = await new HtmlAdapter(job, getProvider()).fromBlockSnapshot({
    snapshot: blocks,
  });
  const html = sanitizeSharedHtml(
    output.file,
    undefined,
    [],
    databases,
    new Map([['target', '参考文档']]),
    { allowed, base, found }
  );
  expect([...found]).toEqual(['target']);
  expect(html.match(/data-share-doc="target"/g)).toHaveLength(3);
  expect(html).not.toContain(base);
  expect(html).toContain('参考文档');
});
