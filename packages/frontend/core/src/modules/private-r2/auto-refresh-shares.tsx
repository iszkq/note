import { notify } from '@affine/component';
import { DocsService } from '@affine/core/modules/doc';
import { WorkspaceService } from '@affine/core/modules/workspace';
import { useService } from '@toeverything/infra';
import { useContext, useEffect, useRef } from 'react';
import {
  applyUpdate,
  Doc as YDoc,
  equalSnapshots,
  snapshot as ySnapshot,
} from 'yjs';

import { PrivateR2Context } from './context';
import { createSharedSnapshot } from './share-snapshot';
import {
  setShareUpdateState,
  setWorkspaceShareState,
} from './share-update-status';

type SharedDocument = {
  docId: string;
  id: string;
  sourceEtag: string | null;
  snapshotVersion: number;
};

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
  const account = connection?.account.login;

  useEffect(() => {
    if (!account || !shareRequest || !getSharedSource) return;
    if (!syncReady) {
      setWorkspaceShareState(account, workspace.id, 'waiting');
      return;
    }
    const request = shareRequest;
    const getSource = getSharedSource;
    const currentAccount = account;
    let cancelled = false;
    const workspaceId = workspace.id;
    const path = `workspaces/${encodeURIComponent(workspaceId)}/shares`;

    async function loadedDocMatches(docId: string, bytes?: Uint8Array) {
      const opened = docs.loaded(docId);
      if (!opened) return true;
      try {
        const source = bytes ?? (await getSource(workspaceId, docId)).bytes;
        const remote = new YDoc();
        try {
          applyUpdate(remote, source);
          return equalSnapshots(ySnapshot(opened.doc.yDoc), ySnapshot(remote));
        } finally {
          remote.destroy();
        }
      } finally {
        opened.release();
      }
    }

    async function refresh() {
      if (busy.current || cancelled || document.hidden) return;
      busy.current = true;
      let currentDoc: string | undefined;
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
          currentDoc = share.docId;
          const version = remoteVersions.get(share.docId);
          if (!version) {
            setShareUpdateState(
              currentAccount,
              workspaceId,
              share.docId,
              'waiting'
            );
            continue;
          }
          if (version === share.sourceEtag && share.snapshotVersion === 5) {
            const matches = await loadedDocMatches(share.docId);
            setShareUpdateState(
              currentAccount,
              workspaceId,
              share.docId,
              matches ? 'synced' : 'waiting'
            );
            continue;
          }
          setShareUpdateState(
            currentAccount,
            workspaceId,
            share.docId,
            'updating'
          );
          const source = await getSource(workspaceId, share.docId);
          if (source.etag === share.sourceEtag && share.snapshotVersion === 5) {
            const matches = await loadedDocMatches(share.docId, source.bytes);
            setShareUpdateState(
              currentAccount,
              workspaceId,
              share.docId,
              matches ? 'synced' : 'waiting'
            );
            continue;
          }
          const { doc, release } = docs.open(share.docId);
          try {
            await doc.waitForSyncReady();
            const remote = new YDoc();
            let remoteState: ReturnType<typeof ySnapshot>;
            try {
              applyUpdate(remote, source.bytes);
              remoteState = ySnapshot(remote);
            } finally {
              remote.destroy();
            }
            const stateBefore = ySnapshot(doc.yDoc);
            if (!equalSnapshots(stateBefore, remoteState)) {
              setShareUpdateState(
                currentAccount,
                workspaceId,
                share.docId,
                'waiting'
              );
              continue;
            }
            const titleBefore = doc.blockSuiteDoc.meta?.title;
            const snapshot = await createSharedSnapshot(doc.blockSuiteDoc);
            if (
              cancelled ||
              !equalSnapshots(stateBefore, ySnapshot(doc.yDoc)) ||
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
            if (!cancelled)
              setShareUpdateState(
                currentAccount,
                workspaceId,
                share.docId,
                equalSnapshots(stateBefore, ySnapshot(doc.yDoc)) &&
                  titleBefore === doc.blockSuiteDoc.meta?.title
                  ? 'synced'
                  : 'waiting'
              );
          } finally {
            release();
          }
        }
        reportedError.current = false;
      } catch (error) {
        // Version conflicts and revocations are expected; the next pass retries.
        if (!cancelled) {
          if (currentDoc)
            setShareUpdateState(
              currentAccount,
              workspaceId,
              currentDoc,
              'error'
            );
          else setWorkspaceShareState(currentAccount, workspaceId, 'error');
        }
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
  }, [account, docs, getSharedSource, shareRequest, syncReady, workspace.id]);

  return null;
}
