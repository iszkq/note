// @vitest-environment happy-dom
import { expect, test, vi } from 'vitest';
import type { Store } from '@blocksuite/affine/store';
const fixtures = vi.hoisted(() => ({ fromDocSnapshot: vi.fn() }));
vi.mock('@blocksuite/affine/shared/adapters', () => ({
  titleMiddleware: vi.fn(),
  HtmlAdapter: class {
    fromDocSnapshot = fixtures.fromDocSnapshot;
  },
}));
import { createSharedSnapshot } from './share-snapshot';

test('includes only supported media references without copying their bytes into the snapshot', async () => {
  fixtures.fromDocSnapshot.mockResolvedValue({
    file: '<p>正文</p><p>__AFFINE_SHARE_MEDIA_v1__</p><p>末尾</p>',
    assetsIds: [],
  });
  const page = {
    meta: { title: '标题' },
    workspace: { meta: { docMetas: [] } },
    provider: {},
    getTransformer: () => ({
      docToSnapshot: () => ({
        meta: {},
        blocks: {
          type: 'block',
          id: 'root',
          flavour: 'affine:page',
          props: {},
          children: [
            {
              type: 'block',
              id: 'vblock',
              flavour: 'affine:attachment',
              props: { sourceId: 'v1', name: 'video.mp4', type: 'video/mp4' },
              children: [],
            },
          ],
        },
      }),
      assets: new Map(),
      assetsManager: {},
    }),
    getBlocksByFlavour: () => [
      {
        model: {
          props: { sourceId: 'v1', name: 'video.mp4', type: 'video/mp4' },
        },
      },
      {
        model: {
          props: { sourceId: 'v1', name: 'duplicate.mp4', type: 'video/mp4' },
        },
      },
      {
        model: {
          props: {
            sourceId: 'doc',
            name: 'secret.pdf',
            type: 'application/pdf',
          },
        },
      },
    ],
  } as unknown as Store;
  const result = await createSharedSnapshot(page);
  expect(result).toEqual({
    title: '标题',
    html: '<p>正文</p><div data-share-media="v1"></div><p>末尾</p>',
    media: [{ id: 'v1', name: 'video.mp4', type: 'video/mp4' }],
  });
});

test('a 6 MiB original becomes a protected media reference, not inline base64', async () => {
  fixtures.fromDocSnapshot.mockResolvedValue({
    file: '<p>文字</p><img src="assets/big.png" title="原图说明">',
    assetsIds: ['big'],
  });
  const image = new Blob([new Uint8Array(6 * 1024 ** 2)], {
    type: 'image/png',
  });
  const page = {
    meta: { title: '长图' },
    workspace: { meta: { docMetas: [] } },
    provider: {},
    getTransformer: () => ({
      docToSnapshot: () => ({
        meta: {},
        blocks: { id: 'root', flavour: 'affine:page', props: {}, children: [] },
      }),
      assets: new Map([['big', image]]),
      assetsManager: {},
    }),
  } as unknown as Store;
  const result = await createSharedSnapshot(page);
  expect(result.media).toEqual([
    { id: 'big', type: 'image/png', name: '图片' },
  ]);
  expect(result.html).toContain('data-share-media="big"');
  expect(result.html).toContain('data-share-alt="原图说明"');
  expect(result.html).not.toContain('data:image/png;base64,');
});
