import type { Store } from '@blocksuite/affine/store';
import { applyUpdate, Doc as YDoc, equalSnapshots, snapshot } from 'yjs';

import type { DocsService } from '../doc/services/docs';
import { shareFont } from './share-font';
import { collectShareGraph } from './share-graph';
import { createSharedSnapshot } from './share-snapshot';

export const shareSnapshotVersion = 6;

type EditorFont = Parameters<typeof shareFont>[1];
type Snapshot = Awaited<ReturnType<typeof createSharedSnapshot>>;
type Source = { bytes: Uint8Array; etag: string };
export type ShareDependency = { id: string; etag?: string };

export class ShareSyncPending extends Error {}

export function sharedDocMatches(doc: YDoc, bytes: Uint8Array) {
  const remote = new YDoc();
  try {
    applyUpdate(remote, bytes);
    return equalSnapshots(snapshot(doc), snapshot(remote));
  } finally {
    remote.destroy();
  }
}

export function sharePresentation(
  docs: DocsService,
  ids: Iterable<string>,
  editorFont: EditorFont
) {
  return JSON.stringify(
    [...ids].sort().map(id => {
      const record = docs.list?.doc$(id).value;
      return [
        id,
        record?.meta$.value?.title?.slice(0, 1000) ?? '',
        record?.trash$.value ?? false,
        record ? shareFont(record.getProperties()?.pageFont, editorFont) : null,
      ];
    })
  );
}

export async function sharePresentationKey(value: string) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(value)
  );
  return Array.from(new Uint8Array(digest), byte =>
    byte.toString(16).padStart(2, '0')
  ).join('');
}

export async function buildShareBundle({
  page,
  rootId,
  docs,
  editorFont,
  source,
  rootSource,
  workspaceId,
}: {
  page: Store;
  rootId: string;
  docs: DocsService;
  workspaceId: string;
  editorFont: EditorFont;
  source?: (id: string) => Promise<Source>;
  rootSource?: Source;
}) {
  const eligible = new Set(
    (page.workspace?.meta.docMetas ?? [])
      .filter(
        meta =>
          !meta.trash &&
          meta.id !== workspaceId &&
          docs.list?.doc$(meta.id).value
      )
      .map(meta => meta.id)
  );
  // Capture presentation for precisely the documents included in this bundle.
  const before = new Map<string, string>();
  const result = await collectShareGraph<{ document: Snapshot; etag?: string }>(
    rootId,
    async id => {
      const links = new Set<string>();
      const record = docs.list?.doc$(id).value;
      before.set(id, sharePresentation(docs, [id], editorFont));
      const options = {
        links,
        eligible,
        font: shareFont(record?.getProperties()?.pageFont, editorFont),
      };
      if (id === rootId) {
        return {
          snapshot: {
            document: await createSharedSnapshot(page, options),
            etag: rootSource?.etag,
          },
          links: [...links],
        };
      }
      const remote = await source?.(id);
      const { doc, release } = docs.open(id);
      try {
        await doc.waitForSyncReady();
        const local = snapshot(doc.yDoc);
        if (
          doc.trash$.value ||
          (remote && !sharedDocMatches(doc.yDoc, remote.bytes))
        )
          throw new ShareSyncPending();
        const document = await createSharedSnapshot(doc.blockSuiteDoc, options);
        if (!equalSnapshots(local, snapshot(doc.yDoc)))
          throw new ShareSyncPending();
        return {
          snapshot: { document, etag: remote?.etag },
          links: [...links],
        };
      } finally {
        release();
      }
    }
  );

  if (
    [...before].some(
      ([id, key]) => sharePresentation(docs, [id], editorFont) !== key
    )
  )
    throw new ShareSyncPending();
  const root = result.get(rootId);
  if (!root) throw new Error('主文档不在分享快照中');
  const presentationKey = await sharePresentationKey(
    sharePresentation(docs, result.keys(), editorFont)
  );
  const children = [...result].flatMap(([id, value]) =>
    id === rootId
      ? []
      : [{ id, ...value.document, ...(value.etag ? { etag: value.etag } : {}) }]
  );
  const bundle = {
    ...root.document,
    presentationKey,
    ...(children.length ? { children } : {}),
  };
  // Leave space under the API's 8 MiB request limit for the request envelope.
  if (
    new TextEncoder().encode(JSON.stringify(bundle)).length >
    8 * 1024 * 1024 - 4096
  )
    throw new Error('主文档和关联文档的分享内容合计超过 8 MiB');
  return bundle;
}
