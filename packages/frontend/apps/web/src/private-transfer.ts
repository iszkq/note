import { applyUpdate, Doc } from 'yjs';

import type { PrivateApi } from './private-api';

export const transferExtension = '.affine-transfer';
const magic = 'AFFINE-WORKSPACE-TRANSFER 1\n';
const end = 'AFFINE-WORKSPACE-END 1\n';
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const maxDocs = 50_000;
const maxBlobs = 50_000;
const maxHeader = 4096;
const normalMime = 'application/octet-stream';
const maxDoc = 16 * 1024 ** 2;
const maxBlob = 64 * 1024 ** 2;
const workspaceId = /^[a-zA-Z0-9_-]{1,100}$/;
const checksum = /^[a-f0-9]{64}$/;
const isId = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length > 0 &&
  encoder.encode(value).length <= 200 &&
  !/[\x00-\x1f]/.test(value);

type Bucket = 'docs' | 'blobs';
type Index = { key: string; etag: string };
type ObjectHeader = {
  bucket: Bucket;
  key: string;
  size: number;
  sha256: string;
  mime: string;
};
type PackageHeader = {
  workspace: string;
  documents: number;
  attachments: number;
};
export type TransferProgress = (done: number, total: number) => void;

function badPackage(): never {
  throw new Error('迁移包格式无效、已损坏或下载不完整');
}

function normalizeMime(value: unknown) {
  return typeof value === 'string' &&
    value.length <= 127 &&
    /^[a-zA-Z0-9!#$&^_.+-]+\/[a-zA-Z0-9!#$&^_.+-]+$/.test(value)
    ? value
    : normalMime;
}

function headerIsValid(value: unknown): value is PackageHeader {
  if (!value || typeof value !== 'object') return false;
  const v = value as PackageHeader;
  return (
    typeof v.workspace === 'string' &&
    workspaceId.test(v.workspace) &&
    Number.isSafeInteger(v.documents) &&
    v.documents >= 1 &&
    v.documents <= maxDocs &&
    Number.isSafeInteger(v.attachments) &&
    v.attachments >= 0 &&
    v.attachments <= maxBlobs
  );
}

function objectIsValid(value: unknown): value is ObjectHeader {
  if (!value || typeof value !== 'object') return false;
  const v = value as ObjectHeader;
  return (
    (v.bucket === 'docs' || v.bucket === 'blobs') &&
    isId(v.key) &&
    Number.isSafeInteger(v.size) &&
    v.size >= (v.bucket === 'docs' ? 1 : 0) &&
    v.size <= (v.bucket === 'docs' ? maxDoc : maxBlob) &&
    typeof v.sha256 === 'string' &&
    checksum.test(v.sha256) &&
    typeof v.mime === 'string' &&
    normalizeMime(v.mime) === v.mime
  );
}

function routeKey(value: string) {
  // Literal dot segments are normalized by URL(), including encoded dots.
  if (!isId(value) || value === '.' || value === '..') badPackage();
  return encodeURIComponent(value);
}

function options(signal: AbortSignal, init?: RequestInit): RequestInit {
  return {
    ...init,
    signal: AbortSignal.any([signal, AbortSignal.timeout(180_000)]),
  };
}

async function digest(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer));
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

function framed(value: object) {
  const bytes = encoder.encode(JSON.stringify(value));
  if (bytes.length <= 0 || bytes.length > maxHeader) badPackage();
  const result = new Uint8Array(4 + bytes.length);
  new DataView(result.buffer).setUint32(0, bytes.length);
  result.set(bytes, 4);
  return result.buffer;
}

class PackageReader {
  private position = 0;
  constructor(readonly file: Blob) {}
  get done() {
    return this.position === this.file.size;
  }
  slice(length: number) {
    const start = this.position;
    if (
      !Number.isSafeInteger(length) ||
      length < 0 ||
      start + length > this.file.size
    )
      badPackage();
    this.position += length;
    return this.file.slice(start, this.position);
  }
  async marker(value: string) {
    const bytes = encoder.encode(value);
    const actual = new Uint8Array(await this.slice(bytes.length).arrayBuffer());
    if (!bytes.every((b, i) => b === actual[i])) badPackage();
  }
  async record(): Promise<unknown> {
    const length = new DataView(await this.slice(4).arrayBuffer()).getUint32(0);
    if (length <= 0 || length > maxHeader) badPackage();
    try {
      return JSON.parse(decoder.decode(await this.slice(length).arrayBuffer()));
    } catch {
      badPackage();
    }
  }
}

async function getIndex(api: PrivateApi, path: string, signal: AbortSignal) {
  const payload = (await (
    await api.fetch(path, options(signal))
  ).json()) as Index[];
  if (
    !Array.isArray(payload) ||
    payload.length > maxDocs ||
    payload.some(i => !isId(i?.key) || typeof i.etag !== 'string' || !i.etag)
  ) {
    throw new Error('云端文件清单无效或超过迁移包容量限制');
  }
  return payload;
}

async function inventory(api: PrivateApi, source: string, signal: AbortSignal) {
  const path = 'workspaces/' + routeKey(source);
  const [docs, blobs, removedDocs, removedBlobs] = await Promise.all(
    ['docs', 'blobs', 'deleted-docs', 'deleted-blobs'].map(kind =>
      getIndex(api, path + '/' + kind, signal)
    )
  );
  const gather = (bucket: Bucket, current: Index[], removed: Index[]) => {
    const excluded = new Set(removed.map(x => x.key));
    return current
      .filter(x => !excluded.has(x.key))
      .map(x => ({ ...x, bucket }))
      .sort((a, b) => (a.key < b.key ? -1 : a.key === b.key ? 0 : 1));
  };
  return [
    ...gather('docs', docs, removedDocs),
    ...gather('blobs', blobs, removedBlobs),
  ];
}

export async function exportWorkspaceTransfer(
  api: PrivateApi,
  source: string,
  write: (data: ArrayBuffer) => Promise<void>,
  progress: TransferProgress,
  signal: AbortSignal
) {
  const index = await inventory(api, source, signal);
  const documents = index.filter(x => x.bucket === 'docs').length;
  const metadata = {
    workspace: source,
    documents,
    attachments: index.length - documents,
  };
  if (
    !headerIsValid(metadata) ||
    !index.some(x => x.bucket === 'docs' && x.key === source)
  ) {
    throw new Error('没有找到已同步的工作区目录，请先完成同步再导出');
  }
  let written = 0;
  async function append(data: ArrayBuffer) {
    signal.throwIfAborted();
    if (!Number.isSafeInteger(written + data.byteLength))
      throw new Error('迁移包超过当前浏览器支持的文件大小');
    written += data.byteLength;
    await write(data);
  }
  await append(encoder.encode(magic).buffer);
  await append(framed(metadata));
  progress(0, index.length);
  for (const [i, item] of index.entries()) {
    signal.throwIfAborted();
    const path = [
      'workspaces',
      routeKey(source),
      item.bucket,
      routeKey(item.key),
    ].join('/');
    const response = await api.fetch(path, options(signal));
    if (response.headers.get('ETag') !== item.etag) {
      await response.body?.cancel();
      throw new Error('工作区在导出时发生变化，请暂停编辑后重试');
    }
    const bytes = await response.arrayBuffer();
    const record = {
      bucket: item.bucket,
      key: item.key,
      size: bytes.byteLength,
      mime: normalizeMime(response.headers.get('X-Affine-Blob-Type')),
      sha256: await digest(bytes),
    };
    if (!objectIsValid(record)) throw new Error('云端文件超过允许的大小');
    await append(framed(record));
    await append(bytes);
    progress(i + 1, index.length);
  }
  const final = await inventory(api, source, signal);
  if (JSON.stringify(final) !== JSON.stringify(index)) {
    throw new Error('工作区在导出时发生变化，请暂停编辑后重试');
  }
  await append(encoder.encode(end).buffer);
  return metadata;
}

export async function importWorkspaceTransfer(
  api: PrivateApi,
  file: Blob,
  progress: TransferProgress,
  signal: AbortSignal,
  newWorkspace: string = crypto.randomUUID()
) {
  if (
    !Number.isSafeInteger(file.size) ||
    file.size === 0 ||
    !workspaceId.test(newWorkspace)
  )
    badPackage();
  const reader = new PackageReader(file);
  await reader.marker(magic);
  const metadata = await reader.record();
  if (!headerIsValid(metadata)) badPackage();
  if (newWorkspace === metadata.workspace)
    throw new Error('不能覆盖现有工作区');
  const root = 'workspaces/' + routeKey(newWorkspace);
  const staging = root + '/migration';
  const total = metadata.documents + metadata.attachments;
  const seen = new Set<string>();
  let documents = 0,
    attachments = 0,
    hasRoot = false;
  let started = false;
  try {
    signal.throwIfAborted();
    started = true;
    await api.fetch(
      staging,
      options(signal, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documents: metadata.documents,
          attachments: metadata.attachments,
        }),
      })
    );
    progress(0, total);
    for (let i = 0; i < total; i++) {
      signal.throwIfAborted();
      const item = await reader.record();
      if (!objectIsValid(item)) badPackage();
      if (item.bucket === 'docs') documents++;
      else attachments++;
      const unique = item.bucket + '/' + item.key;
      if (
        seen.has(unique) ||
        documents > metadata.documents ||
        attachments > metadata.attachments
      )
        badPackage();
      seen.add(unique);
      const isRoot = item.bucket === 'docs' && item.key === metadata.workspace;
      if (item.bucket === 'docs' && item.key === newWorkspace) badPackage();
      if (isRoot) hasRoot = true;
      const blob = reader.slice(item.size);
      const bytes = await blob.arrayBuffer();
      if ((await digest(bytes)) !== item.sha256) badPackage();
      if (item.bucket === 'docs') {
        // Verify a Yjs document before making the new workspace visible.
        const doc = new Doc({ guid: isRoot ? newWorkspace : item.key });
        try {
          applyUpdate(doc, new Uint8Array(bytes));
        } catch {
          badPackage();
        } finally {
          doc.destroy();
        }
      }
      const key = isRoot ? newWorkspace : item.key;
      await api.fetch(
        root + '/migration-' + item.bucket + '/' + routeKey(key),
        options(signal, {
          method: 'PUT',
          body: blob,
          headers: { 'Content-Type': item.mime },
        })
      );
      progress(i + 1, total);
    }
    await reader.marker(end);
    if (
      !reader.done ||
      !hasRoot ||
      documents !== metadata.documents ||
      attachments !== metadata.attachments
    )
      badPackage();
    try {
      await api.fetch(staging, options(signal, { method: 'PATCH' }));
    } catch (error) {
      // If the final response was lost, verify the outcome rather than publish
      // a second copy or try to delete an already completed workspace.
      const result = await api
        .json<{ state: string }>(staging)
        .catch(() => undefined);
      if (result?.state !== 'complete') throw error;
    }
    return { workspaceId: newWorkspace, documents, attachments };
  } catch (error) {
    if (started)
      await api.fetch(staging, { method: 'DELETE' }).catch(() => undefined);
    throw error;
  }
}
