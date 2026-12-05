import { describe, expect, test } from 'vitest';
import { applyUpdate, Doc, encodeStateAsUpdate } from 'yjs';

import type { PrivateApi } from './private-api';
import {
  exportWorkspaceTransfer,
  importWorkspaceTransfer,
} from './private-transfer';

const source = 'old-space';
const target = 'new-space';
const encoded = (doc: Doc) => {
  const copy = new Uint8Array(encodeStateAsUpdate(doc).byteLength);
  copy.set(encodeStateAsUpdate(doc));
  return copy.buffer;
};
function fixture() {
  const tree = new Doc({ guid: source });
  const note = new Doc({ guid: 'page-1' });
  tree.getMap('meta').set('name', '工作区测试');
  tree.getMap('folders').set('folder-1', ['page-1']);
  note.getMap('links').set('linkedPage', 'page-2');
  note.getMap('links').set('asset', 'large-image=');
  const sourceDocs = new Map([
    [source, encoded(tree)],
    ['page-1', encoded(note)],
  ]);
  tree.destroy();
  note.destroy();
  const original = new Uint8Array(9 * 1024 ** 2);
  original[25] = 78;

  const stagedDocs = new Map<string, ArrayBuffer>();
  const stagedBlobs = new Map<string, ArrayBuffer>();
  let state = '';
  const calls: string[] = [];
  let mutate = false;
  const exportApi = {
    fetch: async (path: string) => {
      const parts = path.split('/');
      expect(parts[1]).toBe(source);
      if (parts.length === 3) {
        if (parts[2] === 'docs')
          return Response.json(
            [...sourceDocs.keys()].map(key => ({ key, etag: '"doc"' }))
          );
        if (parts[2] === 'blobs')
          return Response.json([{ key: 'large-image=', etag: '"asset"' }]);
        return Response.json([]);
      }
      if (parts[2] === 'docs')
        return new Response(sourceDocs.get(parts[3]), {
          headers: { ETag: mutate ? '"changed"' : '"doc"' },
        });
      return new Response(original, {
        headers: { ETag: '"asset"', 'X-Affine-Blob-Type': 'image/png' },
      });
    },
  } as PrivateApi;
  const importApi = {
    fetch: async (path: string, init: RequestInit) => {
      calls.push(init.method + ':' + path);
      expect(state).not.toBe('complete');
      if (path.endsWith('/migration')) {
        if (init.method === 'POST') {
          expect(JSON.parse(String(init.body))).toEqual({
            documents: 2,
            attachments: 1,
          });
          state = 'staging';
        }
        if (init.method === 'PATCH') state = 'complete';
        if (init.method === 'DELETE') {
          state = 'aborted';
          stagedDocs.clear();
          stagedBlobs.clear();
        }
      } else {
        const [, space, bucket, key] = path.split('/');
        expect(space).toBe(target);
        const dest = bucket === 'migration-docs' ? stagedDocs : stagedBlobs;
        if (bucket === 'migration-blobs')
          expect(new Headers(init.headers).get('Content-Type')).toBe(
            'image/png'
          );
        dest.set(
          decodeURIComponent(key),
          await (init.body as Blob).arrayBuffer()
        );
      }
      return Response.json({ state });
    },
  } as PrivateApi;
  return {
    exportApi,
    importApi,
    original,
    stagedDocs,
    stagedBlobs,
    calls,
    mutate: () => {
      mutate = true;
    },
    status: () => state,
  };
}
async function packageFor(f: ReturnType<typeof fixture>) {
  const parts: ArrayBuffer[] = [];
  await exportWorkspaceTransfer(
    f.exportApi,
    source,
    async bytes => {
      parts.push(bytes);
    },
    () => undefined,
    new AbortController().signal
  );
  return new Blob(parts);
}

describe('native workspace migration package', () => {
  test('round trips native Yjs root and document IDs plus a file over the Markdown import limit', async () => {
    const f = fixture();
    const file = await packageFor(f);
    await expect(
      importWorkspaceTransfer(
        f.importApi,
        file,
        () => undefined,
        new AbortController().signal,
        target
      )
    ).resolves.toEqual({ workspaceId: target, documents: 2, attachments: 1 });
    expect(f.status()).toBe('complete');
    expect(f.stagedDocs.has(source)).toBe(false);
    const workspace = new Doc({ guid: target });
    const note = new Doc();
    try {
      applyUpdate(workspace, new Uint8Array(f.stagedDocs.get(target)!));
      applyUpdate(note, new Uint8Array(f.stagedDocs.get('page-1')!));
      expect(workspace.getMap('meta').get('name')).toBe('工作区测试');
      expect(workspace.getMap('folders').get('folder-1')).toEqual(['page-1']);
      expect(note.getMap('links').get('linkedPage')).toBe('page-2');
      expect(note.getMap('links').get('asset')).toBe('large-image=');
      const imported = new Uint8Array(f.stagedBlobs.get('large-image=')!);
      expect(imported.byteLength).toBe(f.original.byteLength);
      expect(imported.every((value, i) => value === f.original[i])).toBe(true);
    } finally {
      workspace.destroy();
      note.destroy();
    }
  });

  test('does not publish a truncated or altered package, and discards staging', async () => {
    for (const truncate of [true, false]) {
      const f = fixture();
      const good = await packageFor(f);
      let bad: Blob;
      if (truncate) bad = good.slice(0, good.size - 2);
      else {
        const data = new Uint8Array(await good.arrayBuffer());
        data[data.length - 88] ^= 128;
        bad = new Blob([data]);
      }
      await expect(
        importWorkspaceTransfer(
          f.importApi,
          bad,
          () => undefined,
          new AbortController().signal,
          target
        )
      ).rejects.toThrow('迁移包格式无效');
      expect(f.status()).toBe('aborted');
      expect(f.stagedBlobs.size).toBe(0);
      expect(f.calls.some(x => x.startsWith('PATCH'))).toBe(false);
    }
  });

  test('rejects a source document changed while exporting', async () => {
    const f = fixture();
    f.mutate();
    await expect(packageFor(f)).rejects.toThrow('工作区在导出时发生变化');
  });

  test('rejects a non-migration file before calling the server', async () => {
    const f = fixture();
    await expect(
      importWorkspaceTransfer(
        f.importApi,
        new Blob(['wrong']),
        () => undefined,
        new AbortController().signal,
        target
      )
    ).rejects.toThrow('迁移包格式无效');
    expect(f.calls).toEqual([]);
  });
});
