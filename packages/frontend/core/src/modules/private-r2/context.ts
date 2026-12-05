import { createContext } from 'react';

export const PrivateR2Context = createContext<{
  account: { login: string; name: string };
  prepareShareWorkspace: (workspaceId: string) => Promise<void>;
  shareRequest: <T>(path: string, method?: string, body?: object) => Promise<T>;
  getSharedSource: (
    workspaceId: string,
    docId: string
  ) => Promise<{ bytes: Uint8Array; etag: string }>;
  requestSync: () => void;
  syncReady: boolean;
  syncLabel: string;
  syncMessage: string;
  logout: () => Promise<void>;
  logoutError: string;
} | null>(null);
