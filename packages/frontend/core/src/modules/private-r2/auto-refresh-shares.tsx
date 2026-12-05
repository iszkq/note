import { notify } from '@affine/component';
import { DocsService } from '@affine/core/modules/doc';
import { WorkspaceService } from '@affine/core/modules/workspace';
import { useService } from '@toeverything/infra';
import { useContext, useEffect, useRef } from 'react';
import { applyUpdate, Doc as YDoc, encodeStateAsUpdate } from 'yjs';

import { PrivateR2Context } from './context';
import { createSharedSnapshot } from './share-snapshot';

type SharedDocument = {
  docId: string;
  id: string;
  sourceEtag: string | null;
  snapshotVersion: number;
};

const sameBytes = (left: Uint8Array, right: Uint8Array) =>
  left.length === right.length &&
  left.every((byte, index) => byte === right[index]);

/** Refresh existing shares only after the private workspace has synced. */
export function AutoRefreshPrivateShares() {
  const connection = useContext(PrivateR2Context);
  const workspace = useService(WorkspaceService).workspace;
  const docs = useService(DocsService);
  const reportedError = useRef(false);
  const busy = useRef(false);
  const syncReady = connection?.syncReady ?? false;
  const shareRequest = connection?.shareRequest;
  const getSharedSource = connection?.getSharedSource;

  useEffect(() => {
    if (!syncReady || !shareRequest || !getSharedSource) return;
    const request = shareRequest;
    const getSource = getSharedSource;
    let cancelled = false;
    const workspaceId = workspace.id;
    const path = `workspaces/${encodeURIComponent(workspaceId)}/shares`;

    async function refresh() {
      if (busy.current || cancelled || document.hidden) return;
      busy.current = true;
      try {
        const [shares, versions] = await Promise.all([
          request<SharedDocument[]>(path),
          request<{ key: string; etag: string }[]>(
            `workspaces/${encodeURIComponent(workspaceId)}/docs`
          ),
        ]);
        const remoteVersions = new Map(
          versions.map(value => [value.key, value.etag])
        );
        for (const share of shares) {
          if (cancelled) return;
          const version = remoteVersions.get(share.docId);
          if (
            !version ||
            (version === share.sourceEtag && share.snapshotVersion === 2)
          )
            continue;
          const source = await getSource(workspaceId, share.docId);
          if (source.etag === share.sourceEtag && share.snapshotVersion === 2)
            continue;
          const { doc, release } = docs.open(share.docId);
          try {
            await doc.waitForSyncReady();
            const remote = new YDoc();
            let remoteState: Uint8Array;
            try {
              applyUpdate(remote, source.bytes);
              remoteState = encodeStateAsUpdate(remote);
            } finally {
              remote.destroy();
            }
            const stateBefore = encodeStateAsUpdate(doc.yDoc);
            if (!sameBytes(stateBefore, remoteState)) continue;
            const titleBefore = doc.blockSuiteDoc.meta?.title;
            const snapshot = await createSharedSnapshot(doc.blockSuiteDoc);
            if (
              cancelled ||
              !sameBytes(stateBefore, encodeStateAsUpdate(doc.yDoc)) ||
              titleBefore !== doc.blockSuiteDoc.meta?.title
            )
              continue;
            await request(
              `${path}/${encodeURIComponent(share.docId)}`,
              'PATCH',
              {
                shareId: share.id,
                sourceEtag: source.etag,
                autoSnapshot: snapshot,
              }
            );
          } finally {
            release();
          }
        }
        reportedError.current = false;
      } catch (error) {
        // Version conflicts and revocations are expected; the next pass retries.
        const status = (error as { status?: number })?.status;
        if (
          ![404, 409, 410, 412].includes(status ?? 0) &&
          !reportedError.current &&
          !cancelled
        ) {
          reportedError.current = true;
          notify.error({
            title: '分享内容自动更新失败',
            message: '文档已保存，分享内容将在恢复连接后重试。',
          });
        }
      } finally {
        busy.current = false;
      }
    }

    refresh().catch(console.error);
    const timer = window.setInterval(() => {
      refresh().catch(console.error);
    }, 5000);
    const visible = () => {
      if (!document.hidden) refresh().catch(console.error);
    };
    document.addEventListener('visibilitychange', visible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [docs, getSharedSource, shareRequest, syncReady, workspace.id]);

  return null;
}
