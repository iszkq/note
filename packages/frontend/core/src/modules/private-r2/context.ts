import { createContext, type ReactNode } from "react";

export type AccountTheme = 'system' | 'light' | 'dark';

export interface AccountThemePreference {
  storageKey: string;
  get: () => AccountTheme | undefined;
  set: (theme: AccountTheme) => void;
  subscribe: (listener: () => void) => () => void;
}

export interface R2SyncAudit {
  documents: number;
  attachments: number;
  bytes: number | null;
  missingDocuments: number;
  outdatedDocuments: number;
  missingAttachments: number;
  changedDuringCheck: boolean;
  attachmentIssues?: Array<{
    id: string;
    local: boolean;
    reason: "missing" | "size" | "deleted";
    documents: Array<{ id: string; title?: string }>;
  }>;
}

export const PrivateR2Context = createContext<{
  userSettings?: ReactNode;
  themePreference?: AccountThemePreference;
  account: { login: string; name: string };
  prepareShareWorkspace: (workspaceId: string) => Promise<void>;
  shareRequest: <T>(path: string, method?: string, body?: object) => Promise<T>;
  getSharedSource: (
    workspaceId: string,
    docId: string,
  ) => Promise<{ bytes: Uint8Array; etag: string }>;
  openWorkspaceTransfer?: (
    mode: { type: "export"; id: string; name: string } | { type: "import" },
  ) => void;
  prepareStorageCleanup?: () => Promise<void>;
  requestSync: () => void;
  loadDocument?: (workspaceId: string, docId: string) => Promise<boolean>;
  auditWorkspace?: (workspaceId: string) => Promise<R2SyncAudit>;
  syncReady: boolean;
  syncLabel: string;
  syncMessage: string;
  logout: () => Promise<void>;
  logoutError: string;
} | null>(null);
