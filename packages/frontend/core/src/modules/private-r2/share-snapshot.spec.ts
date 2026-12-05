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
