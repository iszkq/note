import { Avatar, Button } from '@affine/component';
import { SettingHeader } from '@affine/component/setting-components';
import { type FormEvent, useEffect, useRef, useState } from 'react';

import {
  type PrivateAccount,
  type PrivateApi,
  PrivateApiError,
} from './private-api';
type Props = {
  api: PrivateApi;
  account: PrivateAccount;
  onUpdated: (account: PrivateAccount) => void;
};

export function PrivateUserSettings({ api, account, onUpdated }: Props) {
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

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
    <section className="private-user-settings">
      <SettingHeader title="用户" subtitle="查看和修改你的 R2 账号资料。" />
      <div className="private-user-summary">
        <Avatar size={48} rounded={8} name={account.name} />
        <div>
          <strong>{account.name}</strong>
          <p>@{account.login}</p>
        </div>
        <span>{account.role === 'admin' ? '管理员' : '普通用户'}</span>
      </div>
      <form onSubmit={save} className="private-user-form">
        <h3>编辑账号资料</h3>
        <p>修改登录名或密码后，其他设备需要重新登录。</p>
        <div className="private-user-fields">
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
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? '正在保存…' : '保存修改'}
          </Button>
        </div>
      </form>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

export function PrivateProfile({
  onClose,
  ...props
}: Props & { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);
  return (
    <dialog
      className="private-admin"
      aria-label="用户设置"
      ref={dialog}
      onClose={onClose}
    >
      <header>
        <strong>账号设置</strong>
        <button onClick={() => dialog.current?.close()}>关闭</button>
      </header>
      <PrivateUserSettings {...props} />
    </dialog>
  );
}
