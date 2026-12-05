type ShareUpdateState = 'waiting' | 'updating' | 'synced' | 'error';

const states = new Map<string, ShareUpdateState>();
const listeners = new Set<() => void>();
const key = (account: string, workspaceId: string, docId: string) =>
  JSON.stringify([account, workspaceId, docId]);

export function getShareUpdateState(
  account: string,
  workspaceId: string,
  docId: string
): ShareUpdateState {
  return (
    states.get(key(account, workspaceId, docId)) ??
    states.get(key(account, workspaceId, '*')) ??
    'waiting'
  );
}

export function setShareUpdateState(
  account: string,
  workspaceId: string,
  docId: string,
  state: ShareUpdateState
) {
  const id = key(account, workspaceId, docId);
  if (states.get(id) === state) return;
  states.set(id, state);
  for (const listener of listeners) listener();
}

export function setWorkspaceShareState(
  account: string,
  workspaceId: string,
  state: ShareUpdateState
) {
  const prefix = JSON.stringify([account, workspaceId]).slice(0, -1) + ',';
  for (const id of states.keys()) if (id.startsWith(prefix)) states.delete(id);
  states.set(key(account, workspaceId, '*'), state);
  for (const listener of listeners) listener();
}

export function subscribeShareUpdateState(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
