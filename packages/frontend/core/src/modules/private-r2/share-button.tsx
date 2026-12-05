import { Button } from '@affine/component';
import { Modal } from '@affine/component/ui/modal';
import type { Store } from '@blocksuite/affine/store';
import {
  type ContextType,
  type FormEvent,
  useContext,
  useEffect,
  useState,
} from 'react';

import { accessForm, field, formActions } from './access-form.css';
import { PrivateR2Context } from './context';
import { createSharedSnapshot } from './share-snapshot';

interface ShareInfo {
  id: string;
  passwordRequired: boolean;
}

export function PrivateShareButton({
  page,
  workspaceId,
}: {
  page: Store;
  workspaceId: string;
}) {
  const [open, setOpen] = useState(false);
  const connection = useContext(PrivateR2Context);
  if (!connection) return null;

  return (
    <>
      <Button onClick={() => setOpen(true)} data-testid="private-share-button">
        分享
      </Button>
      {open && (
        <PrivateShareDialog
          key={page.id}
          page={page}
          path={`workspaces/${encodeURIComponent(workspaceId)}/shares/${encodeURIComponent(page.id)}`}
          api={connection.shareRequest}
          prepareShareWorkspace={connection.prepareShareWorkspace}
          workspaceId={workspaceId}
          close={() => setOpen(false)}
        />
      )}
    </>
  );
}

function PrivateShareDialog({
  page,
  path,
  api,
  prepareShareWorkspace,
  workspaceId,
  close,
}: {
  page: Store;
  path: string;
  api: NonNullable<ContextType<typeof PrivateR2Context>>['shareRequest'];
  prepareShareWorkspace: (workspaceId: string) => Promise<void>;
  workspaceId: string;
  close: () => void;
}) {
  const [share, setShare] = useState<ShareInfo | null>();
  const [passwordMode, setPasswordMode] = useState<'keep' | 'none' | 'set'>(
    'none'
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [password, setPassword] = useState('');
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    void prepareShareWorkspace(workspaceId)
      .then(() => api<ShareInfo | null>(path))
      .then(
        value => {
          if (current) {
            setShare(value);
            setPasswordMode(value?.passwordRequired ? 'keep' : 'none');
          }
        },
        reason => {
          if (current) setError(reason.message);
        }
      );
    return () => {
      current = false;
    };
  }, [api, path, loadAttempt, prepareShareWorkspace, workspaceId]);

  const link = share
    ? new URL(
        `${environment.subPath.replace(/\/$/, '')}/shared/${share.id}`,
        window.location.origin
      ).href
    : '';

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || share === undefined) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const shouldPublish =
        !share ||
        (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') !==
          'password';
      const next = await api<ShareInfo>(path, shouldPublish ? 'PUT' : 'PATCH', {
        ...(shouldPublish ? await createSharedSnapshot(page) : {}),
        ...(passwordMode === 'set'
          ? { password }
          : passwordMode === 'none'
            ? { password: null }
            : {}),
      });
      setShare(next);
      setPassword('');
      setPasswordMode(next.passwordRequired ? 'keep' : 'none');
      setNotice(shouldPublish ? '页面已发布' : '分享密码已更新');
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : '无法保存分享，请重试'
      );
    } finally {
      setBusy(false);
    }
  }

  async function revoke() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api(path, 'DELETE');
      setShare(null);
      setPassword('');
      setPasswordMode('none');
      setConfirmRevoke(false);
      setNotice('分享已取消，原链接已失效');
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : '无法取消分享，请重试'
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      title="分享页面"
      onOpenChange={open => {
        if (!open && !busy) close();
      }}
    >
      <p>
        发布当前页面的只读快照。访客无需登录；可要求输入密码。编辑原文后，如需更新分享内容，请重新发布。
      </p>
      {share === undefined ? (
        error ? (
          <Button
            onClick={() => {
              setError('');
              setLoadAttempt(value => value + 1);
            }}
          >
            重试
          </Button>
        ) : (
          <p role="status">正在读取分享设置…</p>
        )
      ) : (
        <form onSubmit={save} className={accessForm}>
          {link && (
            <label className={field}>
              分享链接
              <input
                readOnly
                value={link}
                onFocus={event => event.currentTarget.select()}
              />
            </label>
          )}
          {link && (
            <div>
              <button
                type="button"
                onClick={() =>
                  void navigator.clipboard.writeText(link).then(
                    () => {
                      setError('');
                      setNotice('链接已复制');
                    },
                    () => setError('无法访问剪贴板，请手动复制链接')
                  )
                }
              >
                复制链接
              </button>
            </div>
          )}
          <label className={field}>
            访问密码
            <select
              aria-label="访问密码"
              value={passwordMode}
              onChange={event => {
                setPasswordMode(
                  event.currentTarget.value as typeof passwordMode
                );
                setPassword('');
              }}
              disabled={busy}
            >
              {share?.passwordRequired && (
                <option value="keep">保留现有密码</option>
              )}
              <option value="none">不设密码</option>
              <option value="set">
                {share?.passwordRequired ? '更改密码' : '设置密码'}
              </option>
            </select>
          </label>
          {passwordMode === 'set' && (
            <label className={field}>
              新密码
              <input
                type="password"
                value={password}
                onChange={event => setPassword(event.currentTarget.value)}
                autoComplete="new-password"
                required
                minLength={8}
                maxLength={256}
                disabled={busy}
              />
            </label>
          )}
          <div className={formActions}>
            <button type="submit" data-primary="true" disabled={busy}>
              {share ? '重新发布' : '发布页面'}
            </button>
            {share &&
              passwordMode !== 'keep' &&
              (share.passwordRequired || passwordMode === 'set') && (
                <button type="submit" value="password" disabled={busy}>
                  只保存密码设置
                </button>
              )}
            {share && !confirmRevoke && (
              <button
                type="button"
                onClick={() => setConfirmRevoke(true)}
                disabled={busy}
              >
                取消分享
              </button>
            )}
            {share && confirmRevoke && (
              <>
                <button
                  type="button"
                  onClick={() => void revoke()}
                  disabled={busy}
                >
                  确认让原链接失效
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmRevoke(false)}
                  disabled={busy}
                >
                  返回
                </button>
              </>
            )}
          </div>
        </form>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </Modal>
  );
}
