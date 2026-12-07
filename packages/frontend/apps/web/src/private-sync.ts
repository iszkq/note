import type { R2SyncAudit } from "@affine/core/modules/private-r2/context";
import {
  privateR2LocalWriteEvent,
  type PrivateR2LocalWrite,
} from "@affine/core/modules/private-r2/events";
import { IndexedDBBlobStorage, IndexedDBDocStorage } from "@affine/nbstore/idb";
import {
  applyUpdate,
  Array as YArray,
  Doc as YDoc,
  equalSnapshots,
  Map as YMap,
  snapshot,
} from "yjs";

import { PrivateApi, PrivateApiError } from "./private-api";

type RemoteObject = { key: string; etag: string; size?: number };
type SyncedDoc = { clock: number; etag: string };
type SyncStatus = "syncing" | "synced" | "offline" | "error";

const period = 5_000;
const blobTimeout = 5 * 60_000;
const connectionTimeout = 10_000;
const mediaConcurrency = 3;
const sameBytes = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((byte, index) => byte === b[index]);

function syncErrorMessage(error: unknown) {
  if (!(error instanceof PrivateApiError))
    return error instanceof Error ? error.message : "";
  if (!error.method || !error.path) return error.message;

  const parts = error.path.split("?")[0].split("/");
  let endpoint = `/v1/${parts[0]}`;
  if (parts[0] === "workspaces") {
    endpoint =
      parts.length > 2
        ? `/v1/workspaces/{工作区}/${parts[2]}`
        : "/v1/workspaces";
  }
  return `${error.message}（${error.method} ${endpoint}）`;
}

function getBlobReferences(bytes: Uint8Array) {
  const doc = new YDoc();
  try {
    applyUpdate(doc, bytes);
    const references = new Set<string>();
    const avatar = doc.getMap("meta").get("avatar");
    if (typeof avatar === "string" && avatar) references.add(avatar);
    for (const block of doc.getMap("blocks").values()) {
      if (!(block instanceof YMap)) continue;
      const flavour = block.get("sys:flavour");
      if (flavour !== "affine:image" && flavour !== "affine:attachment") {
        continue;
      }
      const sourceId = block.get("prop:sourceId");
      if (typeof sourceId === "string" && sourceId) references.add(sourceId);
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
    const pages = doc.getMap("meta").get("pages");
    const items: unknown[] =
      pages instanceof YArray
        ? pages.toArray()
        : Array.isArray(pages)
          ? pages
          : [];
    return items.flatMap((item) => {
      const id =
        item instanceof YMap
          ? item.get("id")
          : item && typeof item === "object" && "id" in item
            ? item.id
            : null;
      const title =
        item instanceof YMap
          ? item.get("title")
          : item && typeof item === "object" && "title" in item
            ? item.title
            : undefined;
      return typeof id === "string" && id
        ? [
            {
              id,
              title:
                typeof title === "string" ? title.slice(0, 240) : undefined,
            },
          ]
        : [];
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
  private readonly blobDownloads = new Map<string, Promise<Blob | null>>();
  private readonly activeBlobDownloads = new Set<Promise<void>>();
  private readonly docDownloads = new Map<
    string,
    Promise<{ bytes: Uint8Array; etag: string }>
  >();
  private localTimer: ReturnType<typeof setTimeout> | undefined;
  private status: SyncStatus = "syncing";
  private detail = "";

  constructor(
    private readonly api: PrivateApi,
    accountId: string,
  ) {
    this.storageFlavour = `r2:${accountId}`;
    this.prefix = `affine-private:${accountId}`;
    this.channel = new BroadcastChannel(
      `affine-local-workspace-changed:${this.storageFlavour}`,
    );
  }

  getWorkspaceIds = () => this.read<string[]>("ids", []);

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
    this.write("ids", next);
    this.channel.postMessage(null);
    window.dispatchEvent(new Event(this.prefix));
  };

  async deleteWorkspace(id: string) {
    this.dirtyDocs.delete(id);
    this.dirtyBlobs.delete(id);
    this.write("deleting", [
      ...new Set([...this.read<string[]>("deleting", []), id]),
    ]);
    this.setWorkspaceIds((ids) => ids.filter((value) => value !== id));
    this.revalidate();
  }

  get isSynced() {
    return this.status === "synced" && !this.hasPendingWrites;
  }

  get hasPendingWrites() {
    return this.dirtyDocs.size > 0 || this.dirtyBlobs.size > 0;
  }

  get statusLabel() {
    switch (this.status) {
      case "syncing":
        return "同步中";
      case "synced":
        return "已同步";
      case "offline":
        return "离线";
      case "error":
        return "同步失败";
    }
  }

  get statusText() {
    if (this.status === "offline") return "离线，尚未同步到 R2";
    if (this.status === "error") {
      return this.detail ? `同步失败 · ${this.detail}` : "同步失败，将重试";
    }
    if (this.hasPendingWrites) return "有本机修改待上传，请保持页面打开";
    return this.status === "synced" ? "已同步到私有 R2" : this.statusLabel;
  }

  private updateStatus(status: SyncStatus, detail = "") {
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
    const onOffline = () => this.updateStatus("offline");
    const onLocalWrite = (event: Event) => {
      const detail = (event as CustomEvent<PrivateR2LocalWrite>).detail;
      if (detail) this.recordLocalWrite(detail);
    };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!this.hasPendingWrites) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener(privateR2LocalWriteEvent, onLocalWrite);
    window.addEventListener("beforeunload", beforeUnload);
    window.addEventListener("online", this.revalidate);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", this.revalidate);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener(privateR2LocalWriteEvent, onLocalWrite);
      window.removeEventListener("beforeunload", beforeUnload);
      if (this.localTimer !== undefined) window.clearTimeout(this.localTimer);
      document.removeEventListener("visibilitychange", onVisibility);
      this.channel.close();
    };
  }

  recordLocalWrite({ workspaceId, ...change }: PrivateR2LocalWrite) {
    if ("doc" in change) {
      const docs = this.dirtyDocs.get(workspaceId) ?? new Map<string, YDoc>();
      docs.set(change.doc.guid, change.doc);
      this.dirtyDocs.set(workspaceId, docs);
    } else {
      const blobs = this.dirtyBlobs.get(workspaceId) ?? new Set<string>();
      blobs.add(change.blob);
      this.dirtyBlobs.set(workspaceId, blobs);
    }
    if (this.status === "synced") this.updateStatus("syncing");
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
      const path = "workspaces/" + encodeURIComponent(id);
      const [
        cloudDocs,
        cloudBlobs,
        removedDocs,
        removedBlobs,
        clocks,
        localDeletes,
        localBlobs,
      ] = await Promise.all([
        this.api.json<RemoteObject[]>(path + "/docs?include=size"),
        this.api.json<RemoteObject[]>(path + "/blobs?include=size"),
        this.api.json<RemoteObject[]>(path + "/deleted-docs"),
        this.api.json<RemoteObject[]>(path + "/deleted-blobs"),
        docs.getDocTimestamps(),
        docs.getPermanentDeletes(),
        blobs.list(),
      ]);
      const deletedDocs = new Set([
        ...removedDocs.map((x) => x.key),
        ...localDeletes,
      ]);
      const deletedBlobs = new Set(removedBlobs.map((x) => x.key));
      const cloudDocIndex = new Map(
        cloudDocs.filter((x) => !deletedDocs.has(x.key)).map((x) => [x.key, x]),
      );
      const cloudBlobIndex = new Map(
        cloudBlobs
          .filter((x) => !deletedBlobs.has(x.key))
          .map((x) => [x.key, x]),
      );
      const records = await this.readDocVersions(id, docs, false);
      const expectedBlobs = new Map<string, number | null>(
        localBlobs
          .filter((x) => !deletedBlobs.has(x.key))
          .map((x) => [x.key, x.size]),
      );
      const localRoot = await docs.getDoc(id);
      const indexed = new Map(
        (localRoot ? getWorkspacePageIds(localRoot.bin) : []).map(
          ({ id, title }) => [id, title],
        ),
      );
      const referrers = new Map<string, string[]>();
      const localKeys = new Set(localBlobs.map((blob) => blob.key));
      const attachmentIssues: NonNullable<R2SyncAudit["attachmentIssues"]> = [];
      let missingDocuments = 0,
        outdatedDocuments = 0;
      for (const key of new Set([
        id,
        ...indexed.keys(),
        ...Object.keys(clocks),
      ])) {
        if (deletedDocs.has(key)) continue;
        const cloud = cloudDocIndex.get(key);
        if (!cloud) missingDocuments++;
        else if (
          clocks[key] &&
          (records.get(key)?.etag !== cloud.etag ||
            records.get(key)?.clock !== clocks[key].getTime())
        )
          outdatedDocuments++;
        const source = await docs.getDoc(key);
        if (source)
          for (const ref of getBlobReferences(source.bin)) {
            if (!expectedBlobs.has(ref)) expectedBlobs.set(ref, null);
            const docs = referrers.get(ref) ?? [];
            if (docs.length < 8) docs.push(key);
            referrers.set(ref, docs);
          }
      }
      let missingAttachments = 0;
      for (const [key, size] of expectedBlobs) {
        const cloud = cloudBlobIndex.get(key);
        if (
          !cloud ||
          (size !== null && cloud.size !== undefined && cloud.size !== size)
        ) {
          missingAttachments++;
          if (attachmentIssues.length < 50)
            attachmentIssues.push({
              id: key,
              local: localKeys.has(key) && Boolean(await blobs.get(key)),
              reason: deletedBlobs.has(key)
                ? "deleted"
                : cloud
                  ? "size"
                  : "missing",
              documents: (referrers.get(key) ?? []).map((docId) => ({
                id: docId,
                title: indexed.get(docId),
              })),
            });
        }
      }
      const remote = [...cloudDocIndex.values(), ...cloudBlobIndex.values()];
      const bytes = remote.every((x) => typeof x.size === "number")
        ? remote.reduce((total, x) => total + (x.size ?? 0), 0)
        : null;
      const after = await docs.getDocTimestamps();
      const changedDuringCheck =
        Object.keys(clocks).length !== Object.keys(after).length ||
        Object.entries(clocks).some(
          ([key, value]) => after[key]?.getTime() !== value.getTime(),
        );
      return {
        documents: cloudDocIndex.size,
        attachments: cloudBlobIndex.size,
        bytes,
        missingDocuments,
        outdatedDocuments,
        missingAttachments,
        changedDuringCheck,
        ...(attachmentIssues.length && { attachmentIssues }),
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
    if (!this.isSynced) throw new Error("工作区尚未完成 R2 同步，请稍后重试");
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
      this.updateStatus("offline");
      return;
    }
    try {
      if (navigator.locks) {
        await navigator.locks.request(
          this.prefix,
          { signal: AbortSignal.timeout(30_000) },
          () => this.syncAccount(),
        );
      } else {
        await this.syncAccount();
      }
      this.updateStatus(this.hasPendingWrites ? "syncing" : "synced");
    } catch (error) {
      if (
        error instanceof PrivateApiError &&
        [409, 412].includes(error.status)
      ) {
        this.updateStatus("syncing");
      } else {
        this.updateStatus("error", syncErrorMessage(error));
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

  private async readDocVersions(
    id: string,
    docs: IndexedDBDocStorage,
    migrate: boolean,
  ) {
    const records = await docs.getPrivateR2DocVersions();
    const key = "docs:" + id;
    const legacy = this.read<Record<string, SyncedDoc>>(key, {});
    for (const [docId, version] of Object.entries(legacy)) {
      if (records.has(docId)) continue;
      if (migrate) await docs.setPrivateR2DocVersion(docId, version);
      records.set(docId, version);
    }
    if (migrate) localStorage.removeItem(`${this.prefix}:${key}`);
    return records;
  }

  private workspaceOrder(ids: Iterable<string>) {
    const path = location.pathname.split("/");
    const index = path.indexOf("workspace");
    const current = index < 0 ? undefined : path[index + 1];
    const all = [...ids];
    const preferred = [
      ...new Set([
        current,
        ...this.dirtyDocs.keys(),
        ...this.dirtyBlobs.keys(),
      ]),
    ].filter((id): id is string => Boolean(id && all.includes(id)));
    return [...preferred, ...all.filter((id) => !preferred.includes(id))];
  }

  loadDocument = async (workspaceId: string, docId: string) => {
    const docs = new IndexedDBDocStorage({
      ...this.workspaceStorage(workspaceId),
      trackDeletedDocs: true,
    });
    docs.connection.connect();
    try {
      await docs.connection.waitForConnected(
        AbortSignal.timeout(connectionTimeout),
      );
      if (await docs.getDoc(docId)) return true;
      if ((await docs.getPermanentDeletes()).includes(docId)) return false;
      try {
        await this.pullDocument(workspaceId, docId, docs);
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
  };

  private pullDocument(
    workspaceId: string,
    docId: string,
    docs: IndexedDBDocStorage,
  ) {
    const path = this.objectPath(workspaceId, "docs", docId);
    const existing = this.docDownloads.get(path);
    if (existing) return existing;
    const loading = (async () => {
      const response = await this.api.fetch(path);
      const etag = response.headers.get("ETag");
      if (!etag) throw new Error("服务未返回文档版本信息，请重试同步");
      const bytes = new Uint8Array(await response.arrayBuffer());
      const stored = await docs.getDoc(docId);
      if (!stored || !sameBytes(stored.bin, bytes)) {
        await docs.pushDocUpdate({ docId, bin: bytes });
      }
      return { bytes, etag };
    })().finally(() => this.docDownloads.delete(path));
    this.docDownloads.set(path, loading);
    return loading;
  }

  private objectPath(
    workspaceId: string,
    section: "docs" | "blobs",
    key: string,
  ) {
    return `workspaces/${encodeURIComponent(workspaceId)}/${section}/${encodeURIComponent(key)}`;
  }

  loadBlob = (workspaceId: string, key: string) => {
    const path = this.objectPath(workspaceId, "blobs", key);
    const existing = this.blobDownloads.get(path);
    if (existing) return existing;
    const loading = this.fetchQueuedBlob(workspaceId, key, path).finally(() => {
      this.blobDownloads.delete(path);
    });
    this.blobDownloads.set(path, loading);
    return loading;
  };

  private async fetchQueuedBlob(
    workspaceId: string,
    key: string,
    path: string,
  ) {
    while (this.activeBlobDownloads.size >= mediaConcurrency) {
      await Promise.race(this.activeBlobDownloads);
    }
    const pending = this.fetchBlob(workspaceId, key, path);
    const finished = pending.then(
      () => {},
      () => {},
    );
    this.activeBlobDownloads.add(finished);
    try {
      return await pending;
    } finally {
      this.activeBlobDownloads.delete(finished);
    }
  }

  private async fetchBlob(workspaceId: string, key: string, path: string) {
    const blobs = new IndexedDBBlobStorage(this.workspaceStorage(workspaceId));
    blobs.connection.connect();
    try {
      await blobs.connection.waitForConnected(
        AbortSignal.timeout(connectionTimeout),
      );
      const cached = await blobs.get(key);
      if (cached)
        return new Blob([new Uint8Array(cached.data)], { type: cached.mime });

      const response = await this.api.fetch(path, {
        signal: AbortSignal.timeout(blobTimeout),
      });
      const data = new Uint8Array(await response.arrayBuffer());
      const mime =
        response.headers.get("X-Affine-Blob-Type") ??
        response.headers.get("Content-Type") ??
        "application/octet-stream";
      try {
        await blobs.set({ key, data, mime });
      } catch (error) {
        if (!(
          error instanceof DOMException && error.name === "QuotaExceededError"
        ))
          throw error;
      }
      return new Blob([data], { type: mime });
    } catch (error) {
      if (error instanceof PrivateApiError && [404, 410].includes(error.status))
        return null;
      throw error;
    } finally {
      blobs.connection.disconnect();
    }
  }

  private async syncAccount() {
    const remote = new Set(await this.api.json<string[]>("workspaces"));
    const known = new Set(this.read<string[]>("remote-ids", []));
    const pendingDeletes = new Set(this.read<string[]>("deleting", []));
    this.setWorkspaceIds((ids) =>
      ids.filter(
        (id) => !pendingDeletes.has(id) && (!known.has(id) || remote.has(id)),
      ),
    );
    if (remote.size === 0 || this.getWorkspaceIds().length > 0)
      this.markIndexReady();
    let failure: unknown;
    // Make the workspace index and metadata usable before the bulk sync.
    const visible = new Set(this.getWorkspaceIds());
    for (const id of this.workspaceOrder(remote)) {
      if (visible.has(id) || pendingDeletes.has(id)) continue;
      try {
        if (await this.loadDocument(id, id)) {
          known.add(id);
          this.write("remote-ids", [...known]);
          if (!this.read<string[]>("deleting", []).includes(id)) {
            this.setWorkspaceIds((ids) => [...ids, id]);
            this.markIndexReady();
          }
        }
      } catch (error) {
        failure ??= error;
      }
    }
    for (const id of pendingDeletes) {
      this.updateStatus("syncing");
      await this.api.fetch("workspaces/" + encodeURIComponent(id), {
        method: "DELETE",
      });
      this.write(
        "deleting",
        this.read<string[]>("deleting", []).filter((value) => value !== id),
      );
    }
    const workspaces = this.workspaceOrder(
      new Set([...remote, ...this.getWorkspaceIds()]),
    );
    for (const id of workspaces) {
      if (pendingDeletes.has(id)) continue;
      try {
        if (!remote.has(id)) {
          this.updateStatus("syncing");
          try {
            await this.api.fetch("workspaces/" + encodeURIComponent(id), {
              method: "PUT",
            });
          } catch (error) {
            if (error instanceof PrivateApiError && error.status === 410) {
              this.setWorkspaceIds((ids) =>
                ids.filter((value) => value !== id),
              );
              continue;
            }
            throw error;
          }
        }
        const docFailure = await this.syncWorkspaceDocs(id);
        failure ??= docFailure;
        if (!known.has(id) && this.getWorkspaceIds().includes(id)) {
          known.add(id);
          this.write("remote-ids", [...known]);
        }
      } catch (error) {
        if (
          error instanceof PrivateApiError &&
          [404, 410].includes(error.status)
        ) {
          failure ??= new PrivateApiError(409, "资料已更新");
        } else {
          failure ??= error;
        }
      }
    }
    if (!this.canOpenEditor && !failure) this.markIndexReady();
    if (failure) throw failure;
  }

  private workspaceStorage(id: string) {
    return { id, type: "workspace" as const, flavour: this.storageFlavour };
  }

  private async syncWorkspaceDocs(id: string) {
    const docs = new IndexedDBDocStorage({
      ...this.workspaceStorage(id),
      trackDeletedDocs: true,
    });
    const blobs = new IndexedDBBlobStorage(this.workspaceStorage(id));
    docs.connection.connect();
    blobs.connection.connect();
    try {
      const signal = AbortSignal.timeout(connectionTimeout);
      await Promise.all([
        docs.connection.waitForConnected(signal),
        blobs.connection.waitForConnected(signal),
      ]);
      const path = "workspaces/" + encodeURIComponent(id);
      let catalog:
        | Promise<{ remote: Set<string>; deleted: Set<string> }>
        | undefined;
      const loadCatalog = () =>
        (catalog ??= Promise.all([
          this.api.json<RemoteObject[]>(path + "/blobs"),
          this.api.json<RemoteObject[]>(path + "/deleted-blobs"),
        ]).then(([remote, deleted]) => ({
          remote: new Set(remote.map(({ key }) => key)),
          deleted: new Set(deleted.map(({ key }) => key)),
        })));

      const failure = await this.syncDocs(
        path,
        id,
        docs,
        async (refs, existingRefs) => {
          if (!refs.size) return;
          const { remote, deleted } = await loadCatalog();
          for (const key of refs) {
            if (remote.has(key) && !deleted.has(key)) continue;
            const record = await blobs.get(key);
            if (record && !deleted.has(key)) {
              await this.uploadBlob(path, key, record);
              remote.add(key);
              continue;
            }
            // Legacy references can remain while the user edits unrelated content.
            if (
              !this.dirtyBlobs.get(id)?.has(key) &&
              (await existingRefs()).has(key)
            )
              continue;
            throw new Error(
              "本机或 R2 未找到新增附件的原件，相关文档修改保留在本机",
            );
          }
        },
      );

      const dirty = this.dirtyBlobs.get(id);
      const local = await blobs.list();
      const localKeys = new Set(local.map(({ key }) => key));
      if (localKeys.size || dirty?.size) {
        const { remote, deleted } = await loadCatalog();
        for (const key of new Set([...(dirty ?? []), ...localKeys])) {
          if (deleted.has(key)) continue;
          if (!remote.has(key)) {
            const record = await blobs.get(key);
            if (!record) continue;
            await this.uploadBlob(path, key, record);
            remote.add(key);
          }
          if (localKeys.has(key)) dirty?.delete(key);
        }
        if (dirty?.size === 0) this.dirtyBlobs.delete(id);
        if (dirty && [...dirty].some((key) => deleted.has(key))) {
          return failure ?? new Error("R2 已有附件删除记录，本机原件已保留");
        }
      }
      return failure;
    } finally {
      docs.connection.disconnect();
      blobs.connection.disconnect();
    }
  }

  private currentDocument(workspace: string) {
    const route = location.pathname.split("/");
    try {
      const index = route.findIndex(
        (value) => decodeURIComponent(value) === workspace,
      );
      return index < 0 ? undefined : decodeURIComponent(route[index + 1] ?? "");
    } catch {
      return undefined;
    }
  }

  private async uploadBlob(
    path: string,
    key: string,
    record: { data: Uint8Array; mime: string },
  ) {
    this.updateStatus("syncing");
    try {
      await this.api.fetch(`${path}/blobs/${encodeURIComponent(key)}`, {
        method: "PUT",
        headers: { "Content-Type": record.mime || "application/octet-stream" },
        body: new Uint8Array(record.data),
        signal: AbortSignal.timeout(blobTimeout),
      });
    } catch (error) {
      if (error instanceof PrivateApiError && error.status === 410)
        throw new Error(
          "R2 已有附件删除记录，本机原件已保留，请勿清除浏览器数据",
        );
      throw error;
    }
  }

  private async syncDocs(
    path: string,
    id: string,
    docs: IndexedDBDocStorage,
    prepareAssets: (
      refs: Set<string>,
      existingRefs: () => Promise<Set<string>>,
    ) => Promise<void>,
  ) {
    const [objects, removed, localDeletes, clocks] = await Promise.all([
      this.api.json<RemoteObject[]>(`${path}/docs`),
      this.api.json<RemoteObject[]>(`${path}/deleted-docs`),
      docs.getPermanentDeletes(),
      docs.getDocTimestamps(),
    ]);
    const remote = new Map(objects.map((item) => [item.key, item.etag]));
    const deleted = new Set(removed.map((item) => item.key));
    const records = await this.readDocVersions(id, docs, true);
    for (const doc of localDeletes) {
      if (!deleted.has(doc)) {
        // Keep media: a deleted page's attachments can still be referenced
        // by other pages or still be the only recoverable copy.
        await this.api.fetch(`${path}/docs/${encodeURIComponent(doc)}`, {
          method: "DELETE",
        });
        deleted.add(doc);
      }
    }
    for (const doc of deleted) {
      const dirty = this.dirtyDocs.get(id);
      if (dirty?.has(doc) && !localDeletes.includes(doc))
        throw new Error(
          "一篇正在编辑的文档已在另一设备删除，本机仍保留修改，请先复制正文",
        );
      dirty?.delete(doc);
      if (dirty?.size === 0) this.dirtyDocs.delete(id);
      if (clocks[doc]) await docs.deleteDoc(doc);
      if (records.delete(doc)) await docs.setPrivateR2DocVersion(doc, null);
    }
    const candidates = new Set([id, ...remote.keys(), ...Object.keys(clocks)]);
    const currentDoc = this.currentDocument(id);
    // Folder structure is a separate Yjs document, not part of the root index.
    const priority = [id, "db$folders", "db$explorerIcon", currentDoc].filter(
      (key): key is string => !!key && candidates.has(key),
    );
    const ids = new Set([...priority, ...candidates]);
    const syncOne = async (doc: string) => {
      if (deleted.has(doc)) return;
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
        return;
      }
      this.updateStatus("syncing");
      const route = `${path}/docs/${encodeURIComponent(doc)}`;
      let remoteBytes: Uint8Array | undefined;
      if (etag && (previous?.etag !== etag || !clocks[doc])) {
        ({ etag, bytes: remoteBytes } = await this.pullDocument(id, doc, docs));
      }
      const current = await docs.getDoc(doc);
      if (!current) return;
      if (!remoteBytes || !sameBytes(current.bin, remoteBytes)) {
        const bytes = new Uint8Array(current.bin);
        let previousRefs: Set<string> | undefined;
        await prepareAssets(getBlobReferences(bytes), async () => {
          if (previousRefs) return previousRefs;
          if (!etag) return (previousRefs = new Set());
          if (!remoteBytes) {
            const baseline = await this.api.fetch(route);
            if (baseline.headers.get("ETag") !== etag)
              throw new PrivateApiError(412, "文档已更新");
            remoteBytes = new Uint8Array(await baseline.arrayBuffer());
          }
          return (previousRefs = getBlobReferences(remoteBytes));
        });
        const response = await this.api.fetch(route, {
          method: "PUT",
          headers: etag ? { "If-Match": etag } : { "If-None-Match": "*" },
          body: bytes,
        });
        etag = response.headers.get("ETag") ?? undefined;
        if (!etag) throw new Error("服务未返回文档版本信息，请重试同步");
      }
      if (etag) {
        await docs.setPrivateR2DocVersion(doc, {
          clock: current.timestamp.getTime(),
          etag,
        });
        this.settleLocalDoc(id, doc, current.bin);
      }
    };
    let failure: unknown;
    while (ids.size) {
      const next = ids.values().next().value;
      if (!next) break;
      const opening = this.currentDocument(id);
      const doc =
        !priority.includes(next) && opening && ids.has(opening)
          ? opening
          : next;
      ids.delete(doc);
      try {
        await syncOne(doc);
      } catch (error) {
        if (
          error instanceof PrivateApiError &&
          [401, 403].includes(error.status)
        )
          throw error;
        failure ??= error;
      }
    }

    return failure;
  }
}
