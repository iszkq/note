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

export function PrivateProfile({
  api,
  account,
  onUpdated,
  onClose,
}: {
  api: PrivateApi;
  account: PrivateAccount;
  onUpdated: (account: PrivateAccount) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [usage, setUsage] = useState<PrivateStorageUsage>();
  const [usageError, setUsageError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    let active = true;
    void api.json<PrivateStorageUsage>('me/storage').then(
      value => {
        if (active) setUsage(value);
      },
      reason => {
        if (active)
          setUsageError(
            reason instanceof PrivateApiError
              ? reason.message
              : '无法读取存储用量'
          );
      }
    );
    return () => {
      active = false;
    };
  }, [api, loadAttempt]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const password = String(data.get('password') ?? '');
    const login = String(data.get('login') ?? '')
      .trim()
      .toLowerCase();
    const name = String(data.get('name') ?? '').trim();
    setNotice('');
    setError('');
    if (password !== data.get('confirmPassword')) {
      setError('两次输入的新密码不一致');
      return;
    }
    if (login === account.login && name === account.name && !password) {
      setNotice('账号信息没有变化');
      return;
    }
    setBusy(true);
    try {
      const next = await api.json<PrivateAccount>('me', 'PATCH', {
        login,
        name,
        currentPassword: data.get('currentPassword'),
        ...(password && { password }),
      });
      for (const key of ['currentPassword', 'password', 'confirmPassword']) {
        const input = form.elements.namedItem(key);
        if (input instanceof HTMLInputElement) input.value = '';
      }
      onUpdated(next);
      setNotice(
        password || next.login !== account.login
          ? '已保存。其他设备需要重新登录。'
          : '账号信息已保存'
      );
    } catch (reason) {
      setError(
        reason instanceof PrivateApiError ? reason.message : '无法保存账号信息'
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      className="private-admin"
      aria-labelledby="private-profile-title"
      ref={dialog}
      onClose={onClose}
      onCancel={event => {
        if (busy) event.preventDefault();
      }}
    >
      <header>
        <h1 id="private-profile-title">我的账号</h1>
        <button onClick={() => dialog.current?.close()} disabled={busy}>
          关闭
        </button>
      </header>
      <section aria-labelledby="private-storage-heading">
        <h2 id="private-storage-heading">我的存储</h2>
        {usage ? (
          <p>
            <strong>{formatPrivateStorage(usage.bytes)}</strong> ·{' '}
            {usage.documents} 个文档对象 · {usage.attachments} 个附件 ·{' '}
            {usage.shares} 个分享快照
          </p>
        ) : (
          !usageError && <p role="status">正在读取存储用量…</p>
        )}
        {usageError && <p role="alert">{usageError}</p>}
        <p>仅统计本账号已同步到 R2 的资料，不包含浏览器离线缓存。</p>
        <div>
          <button
            onClick={() => {
              setUsage(undefined);
              setUsageError('');
              setLoadAttempt(value => value + 1);
            }}
          >
            刷新用量
          </button>
        </div>
      </section>
      <form onSubmit={save}>
        <h2>修改账号信息</h2>
        <div className="private-fields">
          <label>
            登录名
            <input
              name="login"
              autoComplete="username"
              defaultValue={account.login}
              pattern={'[a-z0-9][a-z0-9_.\\-]{2,63}'}
              required
              disabled={busy}
            />
          </label>
          <label>
            显示名
            <input
              name="name"
              defaultValue={account.name}
              required
              maxLength={100}
              disabled={busy}
            />
          </label>
          <label>
            当前密码
            <input
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              required
              maxLength={256}
              disabled={busy}
            />
          </label>
          <label>
            新密码（留空不改）
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              maxLength={256}
              disabled={busy}
            />
          </label>
          <label>
            确认新密码
            <input
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              minLength={8}
              maxLength={256}
              disabled={busy}
            />
          </label>
          <button type="submit" disabled={busy}>
            {busy ? '正在保存…' : '保存修改'}
          </button>
        </div>
      </form>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </dialog>
  );
}
