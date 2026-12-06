import { applyUpdate, Doc as YDoc, equalSnapshots, snapshot } from 'yjs';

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
