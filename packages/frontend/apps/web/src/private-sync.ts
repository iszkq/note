import { IndexedDBBlobStorage, IndexedDBDocStorage } from '@affine/nbstore/idb';
import { applyUpdate, Doc as YDoc, Map as YMap } from 'yjs';

import { PrivateApi, PrivateApiError } from './private-api';

type RemoteObject = { key: string; etag: string };
type SyncedDoc = { clock: number; etag: string };
type SyncStatus = 'syncing' | 'synced' | 'offline' | 'error';

const period = 5_000;
const sameBytes = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((byte, index) => byte === b[index]);

function syncErrorMessage(error: unknown) {
  if (!(error instanceof PrivateApiError)) return '';
  if (!error.method || !error.path) return error.message;

  const parts = error.path.split('?')[0].split('/');
  let endpoint = `/v1/${parts[0]}`;
  if (parts[0] === 'workspaces') {
    endpoint =
      parts.length > 2
        ? `/v1/workspaces/{工作区}/${parts[2]}`
        : '/v1/workspaces';
  }
  return `${error.message}（${error.method} ${endpoint}）`;
}

function getBlobReferences(bytes: Uint8Array) {
  const doc = new YDoc();
  try {
    applyUpdate(doc, bytes);
    const references = new Set<string>();
    const avatar = doc.getMap('meta').get('avatar');
    if (typeof avatar === 'string' && avatar) references.add(avatar);
    for (const block of doc.getMap('blocks').values()) {
      if (!(block instanceof YMap)) continue;
      const flavour = block.get('sys:flavour');
      if (flavour !== 'affine:image' && flavour !== 'affine:attachment') {
        continue;
      }
      const sourceId = block.get('prop:sourceId');
      if (typeof sourceId === 'string' && sourceId) references.add(sourceId);
    }
    return references;
  } finally {
    doc.destroy();
  }
}

export class PrivateWorkspaceSync {
  readonly storageFlavour: string;
  private readonly channel: BroadcastChannel;
  private readonly prefix: string;
  private running?: Promise<void>;
  private pending = false;
  private status: SyncStatus = 'syncing';
  private detail = '';

  constructor(
    private readonly api: PrivateApi,
    accountId: string
  ) {
    this.storageFlavour = `r2:${accountId}`;
    this.prefix = `affine-private:${accountId}`;
    this.channel = new BroadcastChannel(
      `affine-local-workspace-changed:${this.storageFlavour}`
    );
  }

  getWorkspaceIds = () => this.read<string[]>('ids', []);

  get canOpenEditor() {
    return this.status === 'synced' || this.getWorkspaceIds().length > 0;
  }

  setWorkspaceIds = (update: (ids: string[]) => string[]) => {
    const previous = this.getWorkspaceIds();
    const next = [...new Set(update(previous))];
    if (
      next.length === previous.length &&
      next.every((id, i) => id === previous[i])
    )
      return;
    this.write('ids', next);
    this.channel.postMessage(null);
  };

  async deleteWorkspace(id: string) {
    this.write('deleting', [
      ...new Set([...this.read<string[]>('deleting', []), id]),
    ]);
    this.setWorkspaceIds(ids => ids.filter(value => value !== id));
    this.revalidate();
  }

  get isSynced() {
    return this.status === 'synced';
  }

  get statusLabel() {
    switch (this.status) {
      case 'syncing':
        return '同步中';
      case 'synced':
        return '已同步';
      case 'offline':
        return '离线';
      case 'error':
        return '同步失败';
    }
  }

  get statusText() {
    if (this.status === 'offline') return '离线，编辑保存到本机';
    if (this.status === 'error') {
      return this.detail ? `同步失败 · ${this.detail}` : '同步失败，将重试';
    }
    return this.status === 'synced' ? '已同步到私有 R2' : this.statusLabel;
  }

  private updateStatus(status: SyncStatus, detail = '') {
    if (status === this.status && detail === this.detail) return;
    this.status = status;
    this.detail = detail;
    window.dispatchEvent(new Event(this.prefix));
  }

  subscribe = (listener: () => void) => {
    window.addEventListener(this.prefix, listener);
    return () => window.removeEventListener(this.prefix, listener);
  };

  snapshot = () => this.statusText;

  start() {
    const onVisibility = () => {
      if (!document.hidden) this.revalidate();
    };
    const timer = window.setInterval(onVisibility, period);
    const onOffline = () => this.updateStatus('offline');
    window.addEventListener('online', this.revalidate);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', this.revalidate);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibility);
      this.channel.close();
    };
  }

  revalidate = () => {
    this.pending = true;
    void this.flush();
  };

  flush() {
    this.running ??= this.run().finally(() => {
      this.running = undefined;
      if (this.pending) void this.flush();
    });
    return this.running;
  }

  private async run() {
    this.pending = false;
    if (!navigator.onLine) {
      this.updateStatus('offline');
      return;
    }
    try {
      if (navigator.locks) {
        await navigator.locks.request(this.prefix, () => this.syncAccount());
      } else {
        await this.syncAccount();
      }
      this.updateStatus('synced');
    } catch (error) {
      if (
        error instanceof PrivateApiError &&
        [409, 412].includes(error.status)
      ) {
        this.updateStatus('syncing');
      } else {
        this.updateStatus('error', syncErrorMessage(error));
      }
    }
  }

  private read<T>(key: string, fallback: T): T {
    const value = localStorage.getItem(`${this.prefix}:${key}`);
    return value ? JSON.parse(value) : fallback;
  }

  private write(key: string, value: unknown) {
    localStorage.setItem(`${this.prefix}:${key}`, JSON.stringify(value));
  }

  private async syncAccount() {
    for (const id of this.read<string[]>('deleting', [])) {
      this.updateStatus('syncing');
      await this.api.fetch(`workspaces/${id}`, { method: 'DELETE' });
      this.write(
        'deleting',
        this.read<string[]>('deleting', []).filter(value => value !== id)
      );
    }
    const remote = new Set(await this.api.json<string[]>('workspaces'));
    const known = new Set(this.read<string[]>('remote-ids', []));
    const pendingDeletes = new Set(this.read<string[]>('deleting', []));
    this.setWorkspaceIds(ids =>
      ids.filter(id => !known.has(id) || remote.has(id))
    );
    const workspaces = new Set([...remote, ...this.getWorkspaceIds()]);
    let failure: unknown;
    for (const id of workspaces) {
      if (pendingDeletes.has(id)) continue;
      try {
        if (!remote.has(id)) {
          this.updateStatus('syncing');
          try {
            await this.api.fetch(`workspaces/${id}`, { method: 'PUT' });
          } catch (error) {
            if (error instanceof PrivateApiError && error.status === 410) {
              this.setWorkspaceIds(ids => ids.filter(value => value !== id));
              continue;
            }
            throw error;
          }
        }
        await this.syncWorkspace(id);
        known.add(id);
        this.write('remote-ids', [...known]);
        if (!this.read<string[]>('deleting', []).includes(id)) {
          this.setWorkspaceIds(ids => [...ids, id]);
        }
      } catch (error) {
        if (
          error instanceof PrivateApiError &&
          [404, 410].includes(error.status)
        ) {
          // A doc may have been deleted while this sync was running. Re-read the lists.
          failure ??= new PrivateApiError(409, '资料已更新');
        } else {
          failure ??= error;
        }
      }
    }
    if (failure) throw failure;
  }

  private async syncWorkspace(id: string) {
    const options = {
      id,
      type: 'workspace' as const,
      flavour: this.storageFlavour,
    };
    const docs = new IndexedDBDocStorage({
      ...options,
      trackDeletedDocs: true,
    });
    const blobs = new IndexedDBBlobStorage(options);
    docs.connection.connect();
    blobs.connection.connect();
    try {
      await Promise.all([
        docs.connection.waitForConnected(),
        blobs.connection.waitForConnected(),
      ]);
      const path = `workspaces/${id}`;
      const pendingBlobDeletesKey = `deleted-blobs-pending:${id}`;
      const pendingBlobDeletes = new Set(
        this.read<string[]>(pendingBlobDeletesKey, [])
      );
      await this.syncDocs(
        path,
        id,
        docs,
        pendingBlobDeletesKey,
        pendingBlobDeletes
      );
      this.write(pendingBlobDeletesKey, [...pendingBlobDeletes]);
      await this.syncBlobs(path, blobs, pendingBlobDeletes);
      this.write(pendingBlobDeletesKey, []);
    } finally {
      docs.connection.disconnect();
      blobs.connection.disconnect();
    }
  }

  private async syncDocs(
    path: string,
    id: string,
    docs: IndexedDBDocStorage,
    pendingBlobDeletesKey: string,
    pendingBlobDeletes: Set<string>
  ) {
    const [objects, removed, localDeletes, clocks] = await Promise.all([
      this.api.json<RemoteObject[]>(`${path}/docs`),
      this.api.json<RemoteObject[]>(`${path}/deleted-docs`),
      docs.getPermanentDeletes(),
      docs.getDocTimestamps(),
    ]);
    const remote = new Map(objects.map(item => [item.key, item.etag]));
    const deleted = new Set(removed.map(item => item.key));
    const key = `docs:${id}`;
    const records = new Map(
      Object.entries(this.read<Record<string, SyncedDoc>>(key, {}))
    );
    for (const doc of localDeletes) {
      if (!deleted.has(doc)) {
        if (remote.has(doc)) {
          const response = await this.api.fetch(
            `${path}/docs/${encodeURIComponent(doc)}`
          );
          for (const blob of getBlobReferences(
            new Uint8Array(await response.arrayBuffer())
          )) {
            pendingBlobDeletes.add(blob);
            this.write(pendingBlobDeletesKey, [...pendingBlobDeletes]);
          }
        }
        await this.api.fetch(`${path}/docs/${encodeURIComponent(doc)}`, {
          method: 'DELETE',
        });
        deleted.add(doc);
      }
    }
    for (const doc of deleted) {
      if (clocks[doc]) await docs.deleteDoc(doc);
      records.delete(doc);
    }
    const ids = [...new Set([id, ...remote.keys(), ...Object.keys(clocks)])];
    for (const doc of ids) {
      if (deleted.has(doc)) continue;
      const previous = records.get(doc);
      let etag = remote.get(doc);
      if (
        etag &&
        previous?.etag === etag &&
        previous.clock === clocks[doc]?.getTime()
      )
        continue;
      this.updateStatus('syncing');
      const route = `${path}/docs/${encodeURIComponent(doc)}`;
      let remoteBytes: Uint8Array | undefined;
      if (etag && (previous?.etag !== etag || !clocks[doc])) {
        const response = await this.api.fetch(route);
        etag = response.headers.get('ETag') ?? undefined;
        if (!etag) throw new Error('服务未返回文档版本信息，请重试同步');
        remoteBytes = new Uint8Array(await response.arrayBuffer());
        const snapshot = await docs.getDoc(doc);
        if (!snapshot || !sameBytes(snapshot.bin, remoteBytes)) {
          await docs.pushDocUpdate({ docId: doc, bin: remoteBytes });
        }
      }
      const current = await docs.getDoc(doc);
      if (!current) continue;
      if (!remoteBytes || !sameBytes(current.bin, remoteBytes)) {
        const bytes = new Uint8Array(current.bin);
        const response = await this.api.fetch(route, {
          method: 'PUT',
          headers: etag ? { 'If-Match': etag } : { 'If-None-Match': '*' },
          body: bytes,
        });
        etag = response.headers.get('ETag') ?? undefined;
        if (!etag) throw new Error('服务未返回文档版本信息，请重试同步');
      }
      if (etag) records.set(doc, { clock: current.timestamp.getTime(), etag });
      this.write(key, Object.fromEntries(records));
    }

    const liveClocks = await docs.getDocTimestamps();
    const liveBlobReferences = new Set<string>();
    for (const doc of Object.keys(liveClocks)) {
      const record = await docs.getDoc(doc);
      if (!record) continue;
      for (const blob of getBlobReferences(record.bin)) {
        liveBlobReferences.add(blob);
      }
    }
    for (const blob of liveBlobReferences) pendingBlobDeletes.delete(blob);
  }

  private async syncBlobs(
    path: string,
    blobs: IndexedDBBlobStorage,
    pendingBlobDeletes: Set<string>
  ) {
    const [objects, removed, available] = await Promise.all([
      this.api.json<RemoteObject[]>(`${path}/blobs`),
      this.api.json<RemoteObject[]>(`${path}/deleted-blobs`),
      blobs.list(),
    ]);
    const remote = new Set(objects.map(item => item.key));
    const deleted = new Set(removed.map(item => item.key));
    const local = new Set(available.map(item => item.key));
    const known = new Set(this.read<string[]>(`blobs:${path}`, []));
    const blobTransaction = blobs.db.transaction('blobs', 'readonly');
    const blobRecords = await blobTransaction.store.getAll();
    await blobTransaction.done;
    const softDeleted = new Set(
      blobRecords.filter(record => record.deletedAt).map(record => record.key)
    );

    for (const key of deleted) {
      if (local.has(key)) {
        await blobs.delete(key, true);
        local.delete(key);
      }
      known.delete(key);
    }

    for (const key of pendingBlobDeletes) {
      const exists =
        remote.has(key) ||
        local.has(key) ||
        known.has(key) ||
        deleted.has(key) ||
        softDeleted.has(key);
      if (!exists) continue;
      this.updateStatus('syncing');
      if (!deleted.has(key)) {
        await this.api.fetch(`${path}/blobs/${encodeURIComponent(key)}`, {
          method: 'DELETE',
        });
      }
      if (local.has(key)) {
        await blobs.delete(key, true);
        local.delete(key);
      }
      remote.delete(key);
      deleted.add(key);
      known.delete(key);
    }

    for (const key of [...known]) {
      if (local.has(key) || softDeleted.has(key)) continue;
      if (remote.has(key)) {
        this.updateStatus('syncing');
        await this.api.fetch(`${path}/blobs/${encodeURIComponent(key)}`, {
          method: 'DELETE',
        });
        remote.delete(key);
      }
      known.delete(key);
      this.write(`blobs:${path}`, [...known]);
    }

    for (const key of remote) {
      if (deleted.has(key)) continue;
      if (local.has(key)) {
        known.add(key);
        continue;
      }
      if (softDeleted.has(key)) continue;
      this.updateStatus('syncing');
      const response = await this.api.fetch(
        `${path}/blobs/${encodeURIComponent(key)}`
      );
      await blobs.set({
        key,
        data: new Uint8Array(await response.arrayBuffer()),
        mime:
          response.headers.get('X-Affine-Blob-Type') ??
          'application/octet-stream',
      });
      known.add(key);
      this.write(`blobs:${path}`, [...known]);
    }
    for (const key of local) {
      if (remote.has(key) || deleted.has(key)) continue;
      const record = await blobs.get(key);
      if (!record) continue;
      this.updateStatus('syncing');
      await this.api.fetch(`${path}/blobs/${encodeURIComponent(key)}`, {
        method: 'PUT',
        headers: { 'Content-Type': record.mime || 'application/octet-stream' },
        body: new Uint8Array(record.data),
      });
      known.add(key);
      this.write(`blobs:${path}`, [...known]);
    }
    this.write(`blobs:${path}`, [...known]);
  }
}
