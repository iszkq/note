import { type FormEvent, useEffect, useRef, useState } from 'react';

import {
  type PrivateAccount,
  type PrivateApi,
  PrivateApiError,
} from './private-api';

import {
  formatPrivateStorage,
  type PrivateStorageUsage,
} from './private-storage';

interface AccountData {
  bytes: number;
  objects: { key: string; name: string; size: number }[];
}

function errorMessage(reason: unknown) {
  return reason instanceof PrivateApiError
    ? reason.message
    : '操作未能完成，请检查网络后重试';
}

export function PrivateAdmin({
  api,
  onClose,
}: {
  api: PrivateApi;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [accounts, setAccounts] = useState<PrivateAccount[]>([]);
  const [login, setLogin] = useState('');
  const [data, setData] = useState<AccountData>();
  const [total, setTotal] = useState<PrivateStorageUsage>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const active = accounts.find(account => account.login === login);
  const path = `admin/accounts/${encodeURIComponent(login)}`;

  useEffect(() => {
    dialog.current?.showModal();
    api
      .json<PrivateAccount[]>('admin/accounts')
      .then(setAccounts, reason => setError(errorMessage(reason)));
    void api
      .json<PrivateStorageUsage>('admin/storage')
      .then(setTotal, reason => setError(errorMessage(reason)));
  }, [api]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    void run(async () => {
      const account = await api.json<PrivateAccount>(
        'admin/accounts',
        'POST',
        Object.fromEntries(fields)
      );
      setAccounts(previous => [...previous, account]);
      form.reset();
    });
  }

  function patch(fields: {
    name?: string;
    password?: string;
    enabled?: boolean;
  }) {
    return run(async () => {
      const account = await api.json<PrivateAccount>(path, 'PATCH', fields);
      setAccounts(previous =>
        previous.map(value => (value.login === account.login ? account : value))
      );
    });
  }

  async function download(key: string, name: string) {
    await run(async () => {
      const response = await api.fetch(
        `${path}/data?${new URLSearchParams({ object: key })}`
      );
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = name;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }

  return (
    <dialog
      className="private-admin"
      aria-labelledby="private-admin-title"
      ref={dialog}
      onClose={onClose}
    >
      <header>
        <h1 id="private-admin-title">账号管理</h1>
        <button onClick={() => dialog.current?.close()}>关闭</button>
      </header>
      {error && <p role="alert">{error}</p>}
      <section aria-labelledby="private-admin-storage">
        <h2 id="private-admin-storage">全站存储</h2>
        {total && (
          <p>
            <strong>{formatPrivateStorage(total.bytes)}</strong> ·{' '}
            {accounts.length} 个账号 · {total.documents} 个文档对象 ·{' '}
            {total.attachments} 个附件 · {total.shares} 个分享快照
          </p>
        )}
        <div>
          <button
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const [users, usage] = await Promise.all([
                  api.json<PrivateAccount[]>('admin/accounts'),
                  api.json<PrivateStorageUsage>('admin/storage'),
                ]);
                setAccounts(users);
                setTotal(usage);
              })
            }
          >
            刷新总览
          </button>
        </div>
      </section>
      <form onSubmit={create}>
        <h2>创建账号</h2>
        <div className="private-fields">
          <label>
            账号
            <input name="login" pattern="[a-z0-9][a-z0-9_.\-]{2,63}" required />
          </label>
          <label>
            显示名
            <input name="name" maxLength={100} required />
          </label>
          <label>
            初始密码
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
            />
          </label>
          <button type="submit" disabled={busy}>
            创建
          </button>
        </div>
      </form>
      <label>
        选择账号
        <select
          value={login}
          disabled={busy}
          onChange={event => {
            setLogin(event.target.value);
            setData(undefined);
            setError('');
          }}
        >
          <option value="">请选择</option>
          {accounts.map(account => (
            <option key={account.login} value={account.login}>
              {account.name}（{account.login}）
              {account.enabled ? '' : ' · 已停用'}
            </option>
          ))}
        </select>
      </label>
      {active && (
        <section key={active.login}>
          <h2>{active.name}</h2>
          <p>
            {active.role === 'admin' ? '管理员' : '普通账号'} ·{' '}
            {active.enabled ? '已启用' : '已停用'} · 创建于{' '}
            {new Date(active.createdAt).toLocaleDateString()}
          </p>
          <form
            onSubmit={event => {
              event.preventDefault();
              const form = event.currentTarget;
              const fields = new FormData(form);
              const name = String(fields.get('name'));
              const password = String(fields.get('password'));
              void patch({ name, ...(password && { password }) }).finally(
                () => {
                  const input = form.elements.namedItem('password');
                  if (input instanceof HTMLInputElement) input.value = '';
                }
              );
            }}
          >
            <div className="private-fields">
              <label>
                显示名
                <input
                  name="name"
                  defaultValue={active.name}
                  required
                  maxLength={100}
                />
              </label>
              <label>
                新密码
                <input
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                />
              </label>
              <button type="submit" disabled={busy}>
                保存账号信息
              </button>
            </div>
          </form>
          <div className="private-actions">
            <button
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  setData(await api.json<AccountData>(`${path}/data`));
                })
              }
            >
              查看资料和用量
            </button>
            {active.role !== 'admin' && (
              <button
                disabled={busy}
                onClick={() => void patch({ enabled: !active.enabled })}
              >
                {active.enabled ? '停用账号' : '启用账号'}
              </button>
            )}
            {!active.enabled && (
              <button
                className="private-danger"
                disabled={busy}
                onClick={() => {
                  if (
                    !window.confirm(
                      `永久清空 ${active.login} 的云端文档和附件？`
                    )
                  )
                    return;
                  void run(async () => {
                    await api.fetch(`${path}/data`, { method: 'DELETE' });
                    const [updated, usage] = await Promise.all([
                      api.json<AccountData>(`${path}/data`),
                      api.json<PrivateStorageUsage>('admin/storage'),
                    ]);
                    setData(updated);
                    setTotal(usage);
                  });
                }}
              >
                清空云端资料
              </button>
            )}
          </div>
          {data && (
            <>
              <h2>
                {formatPrivateStorage(data.bytes)} · {data.objects.length}{' '}
                个对象
              </h2>
              {data.objects.length > 0 && (
                <ul className="private-objects">
                  {data.objects.map(object => (
                    <li key={object.key}>
                      <div>
                        <strong>{object.name}</strong>
                        <small>
                          {object.key.split('/').slice(0, -1).join('/')} ·{' '}
                          {formatPrivateStorage(object.size)}
                        </small>
                      </div>
                      <button
                        disabled={busy}
                        onClick={() => void download(object.key, object.name)}
                      >
                        下载
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
      )}
    </dialog>
  );
}
