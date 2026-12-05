import type { R2SyncAudit } from '@affine/core/modules/private-r2/context';
import {
  privateR2LocalWriteEvent,
  type PrivateR2LocalWrite,
} from '@affine/core/modules/private-r2/events';
import { IndexedDBBlobStorage, IndexedDBDocStorage } from '@affine/nbstore/idb';
import {
  applyUpdate,
  Array as YArray,
  Doc as YDoc,
  equalSnapshots,
  Map as YMap,
  snapshot,
} from 'yjs';

import { PrivateApi, PrivateApiError } from './private-api';

type RemoteObject = { key: string; etag: string; size?: number };
type SyncedDoc = { clock: number; etag: string };
type SyncStatus = 'syncing' | 'synced' | 'offline' | 'error';

const period = 5_000;
const blobTimeout = 5 * 60_000;
const sameBytes = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((byte, index) => byte === b[index]);

function syncErrorMessage(error: unknown) {
  if (!(error instanceof PrivateApiError))
    return error instanceof Error ? error.message : '';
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

function getWorkspacePageIds(bytes: Uint8Array) {
  const doc = new YDoc();
  try {
    applyUpdate(doc, bytes);
    const pages = doc.getMap('meta').get('pages');
    const items: unknown[] =
      pages instanceof YArray
        ? pages.toArray()
        : Array.isArray(pages)
          ? pages
          : [];
    return items.flatMap(item => {
      const id =
        item instanceof YMap
          ? item.get('id')
          : item && typeof item === 'object' && 'id' in item
            ? item.id
            : null;
      return typeof id === 'string' && id ? [id] : [];
    });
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
  private indexReady = false;
  private readonly dirtyDocs = new Map<string, Map<string, YDoc>>();
  private readonly dirtyBlobs = new Map<string, Set<string>>();
  private backgroundBlobDownload?: AbortController;
  private localTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly references = new Map<
    string,
    Map<string, { clock: number; refs: Set<string> }>
  >();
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
    return this.indexReady || this.getWorkspaceIds().length > 0;
  }

  editorReady = () => this.canOpenEditor;

  private markIndexReady() {
    if (this.indexReady) return;
    this.indexReady = true;
    window.dispatchEvent(new Event(this.prefix));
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
    window.dispatchEvent(new Event(this.prefix));
  };

  async deleteWorkspace(id: string) {
    this.references.delete(id);
    this.dirtyDocs.delete(id);
    this.dirtyBlobs.delete(id);
    this.write('deleting', [
      ...new Set([...this.read<string[]>('deleting', []), id]),
    ]);
    this.setWorkspaceIds(ids => ids.filter(value => value !== id));
    this.revalidate();
  }

  get isSynced() {
    return this.status === 'synced' && !this.hasPendingWrites;
  }

  get hasPendingWrites() {
    return this.dirtyDocs.size > 0 || this.dirtyBlobs.size > 0;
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
    if (this.status === 'offline') return '离线，尚未同步到 R2';
    if (this.status === 'error') {
      return this.detail ? `同步失败 · ${this.detail}` : '同步失败，将重试';
    }
    if (this.hasPendingWrites) return '有本机修改待上传，请保持页面打开';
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
      if (!document.hidden || this.hasPendingWrites) this.revalidate();
    };
    const timer = window.setInterval(() => {
      if (!document.hidden && !this.running) void this.flush();
    }, period);
    const onOffline = () => this.updateStatus('offline');
    const onLocalWrite = (event: Event) => {
      const detail = (event as CustomEvent<PrivateR2LocalWrite>).detail;
      if (detail) this.recordLocalWrite(detail);
    };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!this.hasPendingWrites) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener(privateR2LocalWriteEvent, onLocalWrite);
    window.addEventListener('beforeunload', beforeUnload);
    window.addEventListener('online', this.revalidate);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', this.revalidate);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener(privateR2LocalWriteEvent, onLocalWrite);
      window.removeEventListener('beforeunload', beforeUnload);
      if (this.localTimer !== undefined) window.clearTimeout(this.localTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      this.channel.close();
      this.backgroundBlobDownload?.abort();
    };
  }

  recordLocalWrite({ workspaceId, ...change }: PrivateR2LocalWrite) {
    if ('doc' in change) {
      const docs = this.dirtyDocs.get(workspaceId) ?? new Map<string, YDoc>();
      docs.set(change.doc.guid, change.doc);
      this.dirtyDocs.set(workspaceId, docs);
    } else {
      const blobs = this.dirtyBlobs.get(workspaceId) ?? new Set<string>();
      blobs.add(change.blob);
      this.dirtyBlobs.set(workspaceId, blobs);
    }
    this.backgroundBlobDownload?.abort();
    if (this.status === 'synced') this.updateStatus('syncing');
    else window.dispatchEvent(new Event(this.prefix));
    this.localTimer ??= setTimeout(() => {
      this.localTimer = undefined;
      this.revalidate();
    }, 450);
  }

  private settleLocalDoc(workspaceId: string, id: string, bytes: Uint8Array) {
    const docs = this.dirtyDocs.get(workspaceId);
    const current = docs?.get(id);
    if (!current) return;
    const confirmed = new YDoc();
    try {
      applyUpdate(confirmed, bytes);
      if (!equalSnapshots(snapshot(confirmed), snapshot(current))) return;
      docs?.delete(id);
      if (docs?.size === 0) this.dirtyDocs.delete(workspaceId);
    } finally {
      confirmed.destroy();
    }
  }

  revalidate = () => {
    this.pending = true;
    void this.flush();
  };

  auditWorkspace = async (id: string): Promise<R2SyncAudit> => {
    const options = this.workspaceStorage(id);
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
      const path = 'workspaces/' + encodeURIComponent(id);
      const [
        cloudDocs,
        cloudBlobs,
        removedDocs,
        removedBlobs,
        clocks,
        localDeletes,
        localBlobs,
      ] = await Promise.all([
        this.api.json<RemoteObject[]>(path + '/docs?include=size'),
        this.api.json<RemoteObject[]>(path + '/blobs?include=size'),
        this.api.json<RemoteObject[]>(path + '/deleted-docs'),
        this.api.json<RemoteObject[]>(path + '/deleted-blobs'),
        docs.getDocTimestamps(),
        docs.getPermanentDeletes(),
        blobs.list(),
      ]);
      const deletedDocs = new Set([
        ...removedDocs.map(x => x.key),
        ...localDeletes,
      ]);
      const deletedBlobs = new Set(removedBlobs.map(x => x.key));
      const cloudDocIndex = new Map(
        cloudDocs.filter(x => !deletedDocs.has(x.key)).map(x => [x.key, x])
      );
      const cloudBlobIndex = new Map(
        cloudBlobs.filter(x => !deletedBlobs.has(x.key)).map(x => [x.key, x])
      );
      const records = this.read<Record<string, SyncedDoc>>('docs:' + id, {});
      const expectedBlobs = new Map<string, number | null>(
        localBlobs
          .filter(x => !deletedBlobs.has(x.key))
          .map(x => [x.key, x.size])
      );
      const localRoot = await docs.getDoc(id);
      const indexed = localRoot ? getWorkspacePageIds(localRoot.bin) : [];
      let missingDocuments = 0,
        outdatedDocuments = 0;
      for (const key of new Set([id, ...indexed, ...Object.keys(clocks)])) {
        if (deletedDocs.has(key)) continue;
        const cloud = cloudDocIndex.get(key);
        if (!cloud) missingDocuments++;
        else if (
          clocks[key] &&
          (records[key]?.etag !== cloud.etag ||
            records[key]?.clock !== clocks[key].getTime())
        )
          outdatedDocuments++;
        const source = await docs.getDoc(key);
        if (source)
          for (const ref of getBlobReferences(source.bin)) {
            if (!expectedBlobs.has(ref)) expectedBlobs.set(ref, null);
          }
      }
      let missingAttachments = 0;
      for (const [key, size] of expectedBlobs) {
        const cloud = cloudBlobIndex.get(key);
        if (
          !cloud ||
          (size !== null && cloud.size !== undefined && cloud.size !== size)
        )
          missingAttachments++;
      }
      const remote = [...cloudDocIndex.values(), ...cloudBlobIndex.values()];
      const bytes = remote.every(x => typeof x.size === 'number')
        ? remote.reduce((total, x) => total + (x.size ?? 0), 0)
        : null;
      const after = await docs.getDocTimestamps();
      const changedDuringCheck =
        Object.keys(clocks).length !== Object.keys(after).length ||
        Object.entries(clocks).some(
          ([key, value]) => after[key]?.getTime() !== value.getTime()
        );
      return {
        documents: cloudDocIndex.size,
        attachments: cloudBlobIndex.size,
        bytes,
        missingDocuments,
        outdatedDocuments,
        missingAttachments,
        changedDuringCheck,
      };
    } finally {
      docs.connection.disconnect();
      blobs.connection.disconnect();
    }
  };

  async prepareTransferExport() {
    this.pending = true;
    await this.flush();
    while (this.running) await this.running;
    if (!this.isSynced) throw new Error('工作区尚未完成 R2 同步，请稍后重试');
  }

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
      this.updateStatus(this.hasPendingWrites ? 'syncing' : 'synced');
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

  private workspaceOrder(ids: Iterable<string>) {
    const path = location.pathname.split('/');
    const index = path.indexOf('workspace');
    const current = index < 0 ? undefined : path[index + 1];
    const all = [...ids];
    const preferred = [
      ...new Set([
        ...this.dirtyDocs.keys(),
        ...this.dirtyBlobs.keys(),
        current,
      ]),
    ].filter((id): id is string => Boolean(id && all.includes(id)));
    return [...preferred, ...all.filter(id => !preferred.includes(id))];
  }

  private async primeWorkspaceRoot(id: string) {
    const docs = new IndexedDBDocStorage({
      id,
      type: 'workspace',
      flavour: this.storageFlavour,
      trackDeletedDocs: true,
    });
    docs.connection.connect();
    try {
      await docs.connection.waitForConnected();
      if (await docs.getDoc(id)) return true;
      const key = encodeURIComponent(id);
      try {
        const response = await this.api.fetch(
          'workspaces/' + key + '/docs/' + key
        );
        const etag = response.headers.get('ETag');
        if (!etag) throw new Error('无法读取工作区目录版本');
        const bytes = new Uint8Array(await response.arrayBuffer());
        await docs.pushDocUpdate({ docId: id, bin: bytes });
        if (this.read<string[]>('deleting', []).includes(id)) return false;
        return true;
      } catch (error) {
        if (
          error instanceof PrivateApiError &&
          [404, 410].includes(error.status)
        )
          return false;
        throw error;
      }
    } finally {
      docs.connection.disconnect();
    }
  }

  private async syncAccount() {
    const remote = new Set(await this.api.json<string[]>('workspaces'));
    const known = new Set(this.read<string[]>('remote-ids', []));
    const pendingDeletes = new Set(this.read<string[]>('deleting', []));
    this.setWorkspaceIds(ids =>
      ids.filter(
        id => !pendingDeletes.has(id) && (!known.has(id) || remote.has(id))
      )
    );
    if (remote.size === 0 || this.getWorkspaceIds().length > 0)
      this.markIndexReady();
    let failure: unknown;
    // Make the workspace index and metadata usable before the bulk sync.
    const visible = new Set(this.getWorkspaceIds());
    for (const id of this.workspaceOrder(remote)) {
      if (visible.has(id) || pendingDeletes.has(id)) continue;
      try {
        if (await this.primeWorkspaceRoot(id)) {
          known.add(id);
          this.write('remote-ids', [...known]);
          if (!this.read<string[]>('deleting', []).includes(id)) {
            this.setWorkspaceIds(ids => [...ids, id]);
            this.markIndexReady();
          }
        }
      } catch (error) {
        failure ??= error;
      }
    }
    for (const id of pendingDeletes) {
      this.updateStatus('syncing');
      await this.api.fetch('workspaces/' + encodeURIComponent(id), {
        method: 'DELETE',
      });
      this.write(
        'deleting',
        this.read<string[]>('deleting', []).filter(value => value !== id)
      );
    }
    const workspaces = this.workspaceOrder(
      new Set([...remote, ...this.getWorkspaceIds()])
    );
    const docsSynced: string[] = [];
    for (const id of workspaces) {
      if (pendingDeletes.has(id)) continue;
      try {
        if (!remote.has(id)) {
          this.updateStatus('syncing');
          try {
            await this.api.fetch('workspaces/' + encodeURIComponent(id), {
              method: 'PUT',
            });
          } catch (error) {
            if (error instanceof PrivateApiError && error.status === 410) {
              this.setWorkspaceIds(ids => ids.filter(value => value !== id));
              continue;
            }
            throw error;
          }
        }
        await this.syncWorkspaceDocs(id);
        docsSynced.push(id);
        known.add(id);
        this.write('remote-ids', [...known]);
        if (!this.read<string[]>('deleting', []).includes(id)) {
          this.setWorkspaceIds(ids => [...ids, id]);
          this.markIndexReady();
        }
      } catch (error) {
        if (
          error instanceof PrivateApiError &&
          [404, 410].includes(error.status)
        ) {
          failure ??= new PrivateApiError(409, '资料已更新');
        } else {
          failure ??= error;
        }
      }
    }
    if (!this.canOpenEditor && !failure) this.markIndexReady();
    // Download all document bodies before starting potentially large media transfers.
    for (const id of docsSynced) {
      if (this.pending && this.hasPendingWrites) break;
      if (this.read<string[]>('deleting', []).includes(id)) continue;
      try {
        await this.syncWorkspaceBlobs(id);
      } catch (error) {
        failure ??= error;
      }
    }
    if (failure) throw failure;
  }

  private workspaceStorage(id: string) {
    return { id, type: 'workspace' as const, flavour: this.storageFlavour };
  }

  private async syncWorkspaceDocs(id: string) {
    const docs = new IndexedDBDocStorage({
      ...this.workspaceStorage(id),
      trackDeletedDocs: true,
    });
    docs.connection.connect();
    try {
      await docs.connection.waitForConnected();
      const pendingKey = 'deleted-blobs-pending:' + id;
      const pending = new Set(this.read<string[]>(pendingKey, []));
      await this.syncDocs(
        'workspaces/' + encodeURIComponent(id),
        id,
        docs,
        pendingKey,
        pending
      );
      this.write(pendingKey, [...pending]);
    } finally {
      docs.connection.disconnect();
    }
  }

  private async syncWorkspaceBlobs(id: string) {
    const blobs = new IndexedDBBlobStorage(this.workspaceStorage(id));
    blobs.connection.connect();
    try {
      await blobs.connection.waitForConnected();
      const pendingKey = 'deleted-blobs-pending:' + id;
      const pending = new Set(this.read<string[]>(pendingKey, []));
      const expected = new Set(
        [...(this.references.get(id)?.values() ?? [])].flatMap(item => [
          ...item.refs,
        ])
      );
      await this.syncBlobs(
        'workspaces/' + encodeURIComponent(id),
        id,
        blobs,
        pending,
        expected
      );
      this.write(pendingKey, []);
    } finally {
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
      const dirty = this.dirtyDocs.get(id);
      if (dirty?.has(doc) && !localDeletes.includes(doc))
        throw new Error(
          '一篇正在编辑的文档已在另一设备删除，本机仍保留修改，请先复制正文'
        );
      dirty?.delete(doc);
      if (dirty?.size === 0) this.dirtyDocs.delete(id);
      if (clocks[doc]) await docs.deleteDoc(doc);
      records.delete(doc);
    }
    const candidates = new Set([id, ...remote.keys(), ...Object.keys(clocks)]);
    const route = location.pathname.split('/');
    let currentDoc: string | undefined;
    try {
      if (route.includes(id))
        currentDoc = decodeURIComponent(route[route.indexOf(id) + 1] ?? '');
    } catch {
      /* Ignore a malformed browser path. */
    }
    const ids =
      currentDoc && currentDoc !== id && candidates.has(currentDoc)
        ? [
            id,
            currentDoc,
            ...[...candidates].filter(key => key !== id && key !== currentDoc),
          ]
        : [...candidates];
    for (const doc of ids) {
      if (deleted.has(doc)) continue;
      const previous = records.get(doc);
      let etag = remote.get(doc);
      if (
        etag &&
        previous?.etag === etag &&
        previous.clock === clocks[doc]?.getTime()
      ) {
        if (this.dirtyDocs.get(id)?.has(doc)) {
          const stored = await docs.getDoc(doc);
          if (stored) this.settleLocalDoc(id, doc, stored.bin);
        }
        continue;
      }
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
      if (etag) this.settleLocalDoc(id, doc, current.bin);
    }

    const liveClocks = await docs.getDocTimestamps();
    const cached =
      this.references.get(id) ??
      new Map<string, { clock: number; refs: Set<string> }>();
    const checked = new Map<string, { clock: number; refs: Set<string> }>();
    for (const doc of Object.keys(liveClocks)) {
      const clock = liveClocks[doc].getTime();
      const previous = cached.get(doc);
      if (previous?.clock === clock) {
        checked.set(doc, previous);
        continue;
      }
      const record = await docs.getDoc(doc);
      if (!record) continue;
      checked.set(doc, {
        clock: record.timestamp.getTime(),
        refs: getBlobReferences(record.bin),
      });
    }
    this.references.set(id, checked);
    if (pendingBlobDeletes.size) {
      for (const { refs } of checked.values())
        for (const blob of refs) pendingBlobDeletes.delete(blob);
    }
  }

  private async syncBlobs(
    path: string,
    workspaceId: string,
    blobs: IndexedDBBlobStorage,
    pendingBlobDeletes: Set<string>,
    expected: Set<string>
  ) {
    const [objects, removed] = await Promise.all([
      this.api.json<RemoteObject[]>(`${path}/blobs`),
      this.api.json<RemoteObject[]>(`${path}/deleted-blobs`),
    ]);
    const remote = new Set(objects.map(item => item.key));
    const deleted = new Set(removed.map(item => item.key));
    const known = new Set(this.read<string[]>(`blobs:${path}`, []));
    const blobTransaction = blobs.db.transaction('blobs', 'readonly');
    const blobRecords = await blobTransaction.store.getAll();
    await blobTransaction.done;
    const local = new Set(
      blobRecords.filter(record => !record.deletedAt).map(record => record.key)
    );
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

    for (const key of local) {
      if (remote.has(key) || deleted.has(key)) continue;
      const record = await blobs.get(key);
      if (!record) continue;
      this.updateStatus('syncing');
      await this.api.fetch(`${path}/blobs/${encodeURIComponent(key)}`, {
        method: 'PUT',
        headers: { 'Content-Type': record.mime || 'application/octet-stream' },
        body: new Uint8Array(record.data),
        signal: AbortSignal.timeout(blobTimeout),
      });
      remote.add(key);
      known.add(key);
      this.write(`blobs:${path}`, [...known]);
    }
    this.write(`blobs:${path}`, [...known]);
    for (const key of remote) {
      if (deleted.has(key)) continue;
      if (local.has(key)) {
        known.add(key);
        continue;
      }
      if (softDeleted.has(key)) continue;
      this.updateStatus('syncing');
      const background = new AbortController();
      this.backgroundBlobDownload = background;
      try {
        const response = await this.api.fetch(
          path + '/blobs/' + encodeURIComponent(key),
          {
            signal: AbortSignal.any([
              background.signal,
              AbortSignal.timeout(blobTimeout),
            ]),
          }
        );
        const data = new Uint8Array(await response.arrayBuffer());
        if (background.signal.aborted) return;
        await blobs.set({
          key,
          data,
          mime:
            response.headers.get('X-Affine-Blob-Type') ??
            'application/octet-stream',
        });
      } catch (error) {
        if (background.signal.aborted) return;
        throw error;
      } finally {
        if (this.backgroundBlobDownload === background)
          this.backgroundBlobDownload = undefined;
      }
      known.add(key);
      this.write(`blobs:${path}`, [...known]);
    }
    const dirty = this.dirtyBlobs.get(workspaceId);
    if (dirty) {
      for (const key of dirty) {
        if (remote.has(key) && !deleted.has(key) && local.has(key))
          dirty.delete(key);
      }
      if (!dirty.size) this.dirtyBlobs.delete(workspaceId);
    }
    const missing = [...expected].filter(
      key => !remote.has(key) || deleted.has(key)
    );
    if (missing.length)
      throw new Error(
        '已同步文档仍引用 ' +
          missing.length +
          ' 个云端缺失附件，请到存储页核对 R2'
      );
  }
}
