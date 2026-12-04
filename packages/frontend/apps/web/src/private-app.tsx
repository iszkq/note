import { PrivateR2Context } from '@affine/core/modules/private-r2/context';
import { privateR2AdminEvent } from '@affine/core/modules/private-r2/events';
import {
  type FormEvent,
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
import { PrivateWorkspaceSync } from './private-sync';
import './private.css';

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
  const status = useSyncExternalStore(sync.subscribe, sync.snapshot);
  const [Editor, setEditor] = useState<ReturnType<typeof createEditorApp>>();
  const [admin, setAdmin] = useState(false);
  const [initialSyncFinished, setInitialSyncFinished] = useState(false);
  const [logoutError, setLogoutError] = useState('');

  useEffect(() => sync.start(), [sync]);

  useEffect(() => {
    if (Editor || !initialSyncFinished || !sync.canOpenEditor) return;
    environment.privateR2AccountId = account.id;
    environment.privateR2AccountName = account.name;
    environment.privateR2AccountLogin = account.login;
    environment.privateR2AccountRole = account.role;
    setEditor(() => createEditorApp(sync));
  }, [Editor, initialSyncFinished, sync, status, account]);

  useEffect(() => {
    const openAdmin = () => {
      if (account.role === 'admin') setAdmin(true);
    };
    window.addEventListener(privateR2AdminEvent, openAdmin);
    return () => window.removeEventListener(privateR2AdminEvent, openAdmin);
  }, [account.role]);

  useEffect(() => {
    void sync.flush().finally(() => setInitialSyncFinished(true));
  }, [sync]);

  async function logout() {
    setLogoutError('');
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
            syncLabel: sync.statusLabel,
            syncMessage: status,
            logout,
            logoutError,
          }}
        >
          <Editor />
        </PrivateR2Context.Provider>
      ) : (
        <main className="private-page">
          <section className="private-card">
            <p role="status">
              {initialSyncFinished && !sync.canOpenEditor
                ? status
                : '正在读取账号的工作区…'}
            </p>
            {logoutError && <p role="alert">{logoutError}</p>}
            <div className="private-card-actions">
              {initialSyncFinished && !sync.canOpenEditor && (
                <button onClick={sync.revalidate}>重试</button>
              )}
              <button onClick={() => void logout()}>退出登录</button>
            </div>
          </section>
        </main>
      )}
      {admin && <PrivateAdmin api={api} onClose={() => setAdmin(false)} />}
    </>
  );
}
