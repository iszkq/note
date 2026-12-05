// @vitest-environment happy-dom
import { afterEach, expect, test, vi } from 'vitest';
import { Doc, encodeStateAsUpdate, Map as YMap } from 'yjs';
import type { PrivateApi } from './private-api';
import { PrivateWorkspaceSync } from './private-sync';

const fixture = vi.hoisted(() => ({
  docs: new Map<string, { bin: Uint8Array; timestamp: Date }>(),
  writes: new Map<string, Uint8Array>(),
}));
vi.mock('@affine/nbstore/idb', () => {
  const connection = {
    connect() {},
    disconnect() {},
    async waitForConnected() {},
  };
  return {
    IndexedDBDocStorage: class {
      connection = connection;
      async getDoc(id: string) {
        return fixture.docs.get(id);
      }
      async pushDocUpdate({ docId, bin }: { docId: string; bin: Uint8Array }) {
        fixture.docs.set(docId, { bin, timestamp: new Date(12345) });
      }
      async getDocTimestamps() {
        return Object.fromEntries(
          [...fixture.docs].map(([id, value]) => [id, value.timestamp])
        );
      }
      async getPermanentDeletes() {
        return [];
      }
    },
    IndexedDBBlobStorage: class {
      connection = connection;
      db = {
        transaction: () => ({
          store: { getAll: async () => [] },
          done: Promise.resolve(),
        }),
      };
      async list() {
        return [];
      }
      async set({ key, data }: { key: string; data: Uint8Array }) {
        fixture.writes.set(key, data);
      }
    },
  };
});

afterEach(() => {
  localStorage.clear();
  fixture.docs.clear();
  fixture.writes.clear();
});

test('opens the editor after the workspace root and does not wait for a large attachment', async () => {
  const doc = new Doc();
  doc.getMap('meta').set('name', 'fixture workspace');
  const update = Uint8Array.from(encodeStateAsUpdate(doc));
  doc.destroy();
  const slowAsset = Promise.withResolvers<Response>();
  const downloading = Promise.withResolvers<void>();
  const get = vi.fn(async (path: string): Promise<Response> => {
    if (path === 'workspaces/desk/docs/desk')
      return new Response(update, { headers: { ETag: '"root"' } });
    if (path === 'workspaces/desk/blobs/large') {
      downloading.resolve();
      return slowAsset.promise;
    }
    throw new Error('Unexpected fetch ' + path);
  });
  const json = async (path: string) => {
    if (path === 'workspaces') return ['desk'];
    if (path.endsWith('/docs')) return [{ key: 'desk', etag: '"root"' }];
    if (path.endsWith('/blobs')) return [{ key: 'large', etag: '"blob"' }];
    return [];
  };
  const sync = new PrivateWorkspaceSync(
    { fetch: get, json } as unknown as PrivateApi,
    'test-account'
  );
  const stop = sync.start();
  let editorWasReady = false;
  const listen = sync.subscribe(() => {
    editorWasReady ||= sync.editorReady();
  });
  try {
    expect(sync.editorReady()).toBe(false);
    const finished = sync.flush();
    await downloading.promise;
    expect(editorWasReady).toBe(true);
    expect(sync.editorReady()).toBe(true);
    expect(sync.getWorkspaceIds()).toEqual(['desk']);
    expect(sync.isSynced).toBe(false);
    expect(fixture.writes.has('large')).toBe(false);
    slowAsset.resolve(
      new Response(new Uint8Array([1, 2, 3]), {
        headers: { 'X-Affine-Blob-Type': 'image/png' },
      })
    );
    await finished;
    expect(sync.isSynced).toBe(true);
    expect(fixture.writes.get('large')).toEqual(new Uint8Array([1, 2, 3]));
  } finally {
    listen();
    stop();
  }
});

test('allows a new account with no remote workspaces to open the editor', async () => {
  const sync = new PrivateWorkspaceSync(
    { json: async () => [] } as unknown as PrivateApi,
    'empty-account'
  );
  const stop = sync.start();
  try {
    expect(sync.editorReady()).toBe(false);
    await sync.flush();
    expect(sync.editorReady()).toBe(true);
    expect(sync.getWorkspaceIds()).toEqual([]);
  } finally {
    stop();
  }
});

test('does not show synced or allow silent close while an edit is waiting for R2 acknowledgement', async () => {
  const local = new Doc({ guid: 'desk' });
  local.getMap('meta').set('name', 'before');
  let remote = Uint8Array.from(encodeStateAsUpdate(local));
  let etag = '"before"';
  const waitForAck = Promise.withResolvers<Response>();
  const requestSent = Promise.withResolvers<void>();
  const api = {
    json: async (path: string) => {
      if (path === 'workspaces') return ['desk'];
      if (path === 'workspaces/desk/docs') return [{ key: 'desk', etag }];
      return [];
    },
    fetch: async (path: string, options?: RequestInit) => {
      expect(path).toBe('workspaces/desk/docs/desk');
      if (options?.method === 'PUT') {
        remote = Uint8Array.from(options.body as Uint8Array);
        requestSent.resolve();
        return waitForAck.promise;
      }
      return new Response(remote, { headers: { ETag: etag } });
    },
  } as unknown as PrivateApi;
  const sync = new PrivateWorkspaceSync(api, 'write-test');
  const stop = sync.start();
  try {
    await sync.flush();
    expect(sync.isSynced).toBe(true);
    local.getMap('meta').set('name', 'written but not yet uploaded');
    sync.recordLocalWrite({ workspaceId: 'desk', doc: local });
    const closing = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(closing);
    expect(closing.defaultPrevented).toBe(true);
    expect(sync.isSynced).toBe(false);
    fixture.docs.set('desk', {
      bin: encodeStateAsUpdate(local),
      timestamp: new Date(2020),
    });
    const saving = sync.flush();
    await requestSent.promise;
    expect(sync.hasPendingWrites).toBe(true);
    etag = '"after"';
    waitForAck.resolve(
      new Response(null, { status: 204, headers: { ETag: etag } })
    );
    await saving;
    expect(sync.hasPendingWrites).toBe(false);
    expect(sync.isSynced).toBe(true);
    const saved = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(saved);
    expect(saved.defaultPrevented).toBe(false);
  } finally {
    stop();
    local.destroy();
  }
});

test('reports a missing indexed document and a missing referenced image', async () => {
  const doc = new Doc();
  doc.getMap('meta').set('pages', [{ id: 'missing-doc' }]);
  const image = new YMap();
  image.set('sys:flavour', 'affine:image');
  image.set('prop:sourceId', 'missing-photo');
  doc.getMap('blocks').set('block-1', image);
  fixture.docs.set('desk', {
    bin: encodeStateAsUpdate(doc),
    timestamp: new Date(123),
  });
  doc.destroy();
  const json = async (path: string) => {
    if (path.endsWith('/docs?include=size'))
      return [{ key: 'desk', etag: '"root"', size: 101 }];
    if (path.endsWith('/blobs?include=size'))
      return [{ key: 'another-photo', etag: '"image"', size: 204 }];
    return [];
  };
  localStorage.setItem(
    'affine-private:audit-account:docs:desk',
    JSON.stringify({ desk: { clock: 123, etag: '"root"' } })
  );
  const sync = new PrivateWorkspaceSync(
    { json } as unknown as PrivateApi,
    'audit-account'
  );
  const stop = sync.start();
  try {
    await expect(sync.auditWorkspace('desk')).resolves.toEqual({
      documents: 1,
      attachments: 1,
      bytes: 305,
      missingDocuments: 1,
      outdatedDocuments: 0,
      missingAttachments: 1,
      changedDuringCheck: false,
    });
  } finally {
    stop();
  }
});
