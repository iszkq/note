import { WorkspaceService } from '@affine/core/modules/workspace';
import { useService } from '@toeverything/infra';
import { useContext, useEffect } from 'react';

import { PrivateR2Context } from './context';

/** Triggers server-side removal of obsolete static share payloads. */
export function CompactLegacyPrivateShares() {
  const connection = useContext(PrivateR2Context);
  const workspace = useService(WorkspaceService).workspace;
  const shareRequest = connection?.shareRequest;
  const syncReady = connection?.syncReady;

  useEffect(() => {
    if (!syncReady || !shareRequest) return;
    const path = `workspaces/${encodeURIComponent(workspace.id)}/shares`;
    void shareRequest(path).catch(() => undefined);
  }, [shareRequest, syncReady, workspace.id]);

  return null;
}
