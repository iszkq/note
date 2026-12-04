import { createContext } from 'react';

export const PrivateR2Context = createContext<{
  syncLabel: string;
  syncMessage: string;
  logout: () => Promise<void>;
  logoutError: string;
} | null>(null);
