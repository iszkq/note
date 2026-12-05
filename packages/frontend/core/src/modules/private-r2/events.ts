export const privateR2AdminEvent = 'affine-private-r2-open-admin';
export const privateR2ProfileEvent = 'affine-private-r2-open-profile';
export const privateR2LocalWriteEvent = 'affine-private-r2-local-write';

export type PrivateR2LocalWrite =
  | { workspaceId: string; doc: import('yjs').Doc }
  | { workspaceId: string; blob: string };
