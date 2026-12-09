import { FolderPasswordSettingsProvider } from '@affine/core/modules/organize/folder-password-ui';
import { PrivateR2Context } from '@affine/core/modules/private-r2/context';
import {
  privateR2AdminEvent,
  privateR2ProfileEvent,
} from '@affine/core/modules/private-r2/events';
import {
  type FormEvent,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';

import { createEditorApp } from './app';
import { PrivateAdmin } from './private-admin';
import {
  type PrivateAccount,
  PrivateApi,
  PrivateApiError,
  privateSessionEvent,
} from './private-api';
import { PrivatePreferences } from './private-preferences';
import { PrivateProfile, PrivateUserSettings } from './private-profile';
import { PrivateSharedPage } from './private-shared';
import { PrivateWorkspaceSync } from './private-sync';
import {
  PrivateTransferDialog,
  type TransferMode,
} from './private-transfer-dialog';
import './private.css';

const PublicPuzzle = lazy(() =>
  import('@affine/core/desktop/pages/workspace/recitation/puzzle-route').then(
    module => ({ default: module.PuzzleRoute })
  )
);

const sessionKey = 'affine-private-session-change';

function sessionChanged() {
  localStorage.setItem(sessionKey, crypto.randomUUID());
}

function returnToAccountHome() {
  if (location.pathname === '/' && !location.search && !location.hash) {
    location.reload();
  } else {
    location.replace('/');
  }
}

export function PrivateApp({ apiUrl }: { apiUrl: string }) {
  const api = useMemo(
    () => new PrivateApi(apiUrl, undefined, 'omit'),
    [apiUrl]
  );
  const subPath = environment.subPath.replace(/\/$/, '');
  const pathname = location.pathname.slice(subPath.length);
  const qsl = /^\/qsl\/(challenge|[a-f0-9]{24})\/?$/u.exec(pathname);
  if (qsl && location.pathname.startsWith(subPath + '/')) {
    return (
      <Suspense fallback={<p role="status">正在加载拼拼乐…</p>}>
        <PublicPuzzle
          key={qsl[1]}
          roomId={qsl[1]}
          search={new URLSearchParams(location.search)}
          apiBase={apiUrl}
        />
      </Suspense>
    );
  }
  const match = /^\/shared\/([a-f0-9]{32})\/?$/.exec(
    location.pathname.slice(subPath.length)
  );
  if (match && location.pathname.startsWith(subPath + '/')) {
    return <PrivateSharedPage key={match[1]} api={api} shareId={match[1]} />;
  }
  return <PrivateAccountApp apiUrl={apiUrl} />;
}

function PrivateAccountApp({ apiUrl }: { apiUrl: string }) {
  const api = useMemo(() => new PrivateApi(apiUrl), [apiUrl]);
  const [account, setAccount] = useState<PrivateAccount | null>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api.json<PrivateAccount>('session').then(
      user => {
        if (active) setAccount(user);
      },
      reason => {
        if (!active) return;
        if (reason instanceof PrivateApiError && reason.status === 401)
          setAccount(null);
        else
          setError(
            reason instanceof PrivateApiError
              ? reason.message
              : '无法连接服务，请检查网络后重试'
          );
      }
    );
    const onSession = (event: StorageEvent) => {
      if (event.key === sessionKey) returnToAccountHome();
    };
    window.addEventListener('storage', onSession);
    window.addEventListener(privateSessionEvent, returnToAccountHome);
    return () => {
      active = false;
      window.removeEventListener('storage', onSession);
      window.removeEventListener(privateSessionEvent, returnToAccountHome);
    };
  }, [api]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const user = await api.json<PrivateAccount>('login', 'POST', {
        login: data.get('login'),
        password: data.get('password'),
      });
      sessionChanged();
      setAccount(user);
    } catch (reason) {
      setError(
        reason instanceof PrivateApiError
          ? reason.message
          : '无法连接服务，请检查网络后重试'
      );
    } finally {
      setBusy(false);
    }
  }

  if (account) return <PrivateEditor account={account} url={apiUrl} />;

  return (
    <main className="private-page">
      <section className="private-card">
        <h1>AFFiNE</h1>
        {account === undefined ? (
          error ? (
            <>
              <p role="alert">{error}</p>
              <button onClick={() => location.reload()}>重试</button>
            </>
          ) : (
            <p role="status">正在检查登录状态…</p>
          )
        ) : (
          <form onSubmit={login}>
            <label>
              账号
              <input name="login" autoComplete="username" required autoFocus />
            </label>
            <label>
              密码
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                required
              />
            </label>
            {error && <p role="alert">{error}</p>}
            <button type="submit" disabled={busy}>
              {busy ? '正在登录…' : '登录'}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}

function PrivateEditor({
  account,
  url,
}: {
  account: PrivateAccount;
  url: string;
}) {
  const api = useMemo(() => new PrivateApi(url, account), [url, account]);
  const sync = useMemo(
    () => new PrivateWorkspaceSync(api, account.id),
    [api, account.id]
  );
  const preferences = useMemo(
    () => new PrivatePreferences(api, sync.storageFlavour),
    [api, sync.storageFlavour]
  );
  const prepareShareWorkspace = useCallback(
    async (workspaceId: string) => {
      await api.fetch(`workspaces/${encodeURIComponent(workspaceId)}`, {
        method: 'PUT',
      });
    },
    [api]
  );
  const shareRequest = useCallback(
    <T,>(path: string, method?: string, body?: object) =>
      api.json<T>(path, method, body),
    [api]
  );
  const getSharedSource = useCallback(
    async (workspaceId: string, docId: string) => {
      const response = await api.fetch(
        `workspaces/${encodeURIComponent(workspaceId)}/docs/${encodeURIComponent(docId)}`
      );
      const etag = response.headers.get('ETag');
      if (!etag) throw new Error('无法读取文档版本');
      return { bytes: new Uint8Array(await response.arrayBuffer()), etag };
    },
    [api]
  );
  const status = useSyncExternalStore(sync.subscribe, sync.snapshot);
  const [Editor, setEditor] = useState<ReturnType<typeof createEditorApp>>();
  const [admin, setAdmin] = useState(false);
  const [transfer, setTransfer] = useState<TransferMode>();
  const [profileOpen, setProfileOpen] = useState(false);
  const [profile, setProfile] = useState(account);
  const editorReady = useSyncExternalStore(sync.subscribe, sync.editorReady);
  const startupFailed =
    sync.statusLabel === '同步失败' || sync.statusLabel === '离线';
  const [logoutError, setLogoutError] = useState('');

  useEffect(() => sync.start(), [sync]);
  useEffect(() => preferences.start(), [preferences]);

  useEffect(() => {
    if (Editor || !editorReady) return;
    environment.privateR2AccountId = account.id;
    environment.privateR2AccountName = account.name;
    environment.privateR2AccountLogin = account.login;
    environment.privateR2AccountRole = account.role;
    setEditor(() => createEditorApp(sync, preferences));
  }, [Editor, editorReady, sync, preferences, account]);

  useEffect(() => {
    const openAdmin = () => {
      if (account.role === 'admin') setAdmin(true);
    };
    const openProfile = () => setProfileOpen(true);
    window.addEventListener(privateR2AdminEvent, openAdmin);
    window.addEventListener(privateR2ProfileEvent, openProfile);
    return () => {
      window.removeEventListener(privateR2AdminEvent, openAdmin);
      window.removeEventListener(privateR2ProfileEvent, openProfile);
    };
  }, [account.role]);

  useEffect(() => {
    void sync.flush();
  }, [sync]);

  const prepareStorageCleanup = useCallback(
    () => sync.prepareTransferExport(),
    [sync]
  );
  const updateProfile = useCallback((next: PrivateAccount) => {
    setProfile(next);
    environment.privateR2AccountName = next.name;
    environment.privateR2AccountLogin = next.login;
    sessionChanged();
  }, []);

  async function logout() {
    setLogoutError('');
    if (preferences.hasPendingWrites) {
      try {
        await preferences.flush();
        if (preferences.hasPendingWrites) await preferences.flush();
      } catch {
        // Pending preferences will sync after this account signs in again.
      }
    }
    if (sync.hasPendingWrites) {
      try {
        await sync.prepareTransferExport();
      } catch {
        setLogoutError(
          '还有修改未上传到 R2，已保留当前会话。请先完成同步再退出。'
        );
        return;
      }
    }
    try {
      await api.fetch('logout', { method: 'POST' });
      sessionChanged();
      returnToAccountHome();
    } catch {
      setLogoutError('退出失败，请检查网络');
    }
  }

  return (
    <>
      {Editor ? (
        <PrivateR2Context.Provider
          value={{
            account: profile,
            themePreference: preferences.theme,
            userSettings: (
              <PrivateUserSettings
                api={api}
                account={profile}
                onUpdated={updateProfile}
              />
            ),
            prepareShareWorkspace,
            shareRequest,
            getSharedSource,
            openWorkspaceTransfer: setTransfer,
            prepareStorageCleanup,
            auditWorkspace: sync.auditWorkspace,
            requestSync: sync.revalidate,
            loadDocument: sync.loadDocument,
            syncReady: sync.isSynced,
            syncLabel: sync.statusLabel,
            syncMessage: status,
            logout,
            logoutError,
          }}
        >
          <FolderPasswordSettingsProvider>
            <Editor />
          </FolderPasswordSettingsProvider>
        </PrivateR2Context.Provider>
      ) : (
        <main className="private-page">
          <section className="private-card">
            <p role="status">
              {startupFailed ? status : '正在读取账号的工作区…'}
            </p>
            {logoutError && <p role="alert">{logoutError}</p>}
            <div className="private-card-actions">
              {startupFailed && <button onClick={sync.revalidate}>重试</button>}
            </div>
          </section>
        </main>
      )}
      {admin && <PrivateAdmin api={api} onClose={() => setAdmin(false)} />}
      {profileOpen && (
        <PrivateProfile
          api={api}
          account={profile}
          onClose={() => setProfileOpen(false)}
          onUpdated={updateProfile}
        />
      )}
      {transfer && (
        <PrivateTransferDialog
          api={api}
          mode={transfer}
          prepareExport={() => sync.prepareTransferExport()}
          onImported={sync.revalidate}
          onClose={() => setTransfer(undefined)}
        />
      )}
    </>
  );
}
