import { Tabs } from '@affine/component';
import { Button } from '@affine/component/ui/button';
import { Menu } from '@affine/component/ui/menu';
import { DocsService } from '@affine/core/modules/doc';
import { EditorSettingService } from '@affine/core/modules/editor-setting';
import * as menuStyles from '@affine/core/modules/share-menu/view/share-menu/index.css';
import { ShareExport } from '@affine/core/modules/share-menu/view/share-menu/share-export';
import type { Store } from '@blocksuite/affine/store';
import { InvisibleIcon, LockIcon, ViewIcon } from '@blocksuite/icons/rc';
import { useService } from '@toeverything/infra';
import {
  type ContextType,
  type FormEvent,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from 'react';

import { accessForm, field, formActions } from './access-form.css';
import { PrivateR2Context } from './context';
import { buildShareBundle, ShareSyncPending } from './share-bundle';
import * as styles from './share-panel.css';
import {
  getShareUpdateState,
  setShareUpdateState,
  subscribeShareUpdateState,
} from './share-update-status';

interface ShareInfo {
  id: string;
  passwordRequired: boolean;
}

const shareCache = new WeakMap<object, Map<string, ShareInfo | null>>();

export function PrivateShareButton({
  page,
  workspaceId,
}: {
  page: Store;
  workspaceId: string;
}) {
  const [open, setOpen] = useState(false);
  const connection = useContext(PrivateR2Context);
  const account = connection?.account.login;
  const requestSync = connection?.requestSync;
  useEffect(() => {
    if (!account || !requestSync) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const updated = (
      _update: Uint8Array,
      _origin: unknown,
      _doc: unknown,
      transaction: { local: boolean }
    ) => {
      if (!transaction.local) return;
      setShareUpdateState(account, workspaceId, page.id, 'waiting');
      if (timer) clearTimeout(timer);
      timer = setTimeout(requestSync, 600);
    };
    page.spaceDoc.on('update', updated);
    return () => {
      page.spaceDoc.off('update', updated);
      if (timer) clearTimeout(timer);
    };
  }, [account, requestSync, workspaceId, page]);
  if (!connection) return null;
  let cache = shareCache.get(connection.account);
  if (!cache) {
    cache = new Map();
    shareCache.set(connection.account, cache);
  }

  return (
    <Menu
      items={
        <PrivateShareDialog
          key={page.id}
          page={page}
          account={connection.account.login}
          requestSync={connection.requestSync}
          cache={cache}
          path={`workspaces/${encodeURIComponent(workspaceId)}/shares/${encodeURIComponent(page.id)}`}
          api={connection.shareRequest}
          prepareShareWorkspace={connection.prepareShareWorkspace}
          workspaceId={workspaceId}
        />
      }
      contentOptions={{ className: styles.menu, align: 'end' }}
      rootOptions={{ modal: false, open, onOpenChange: setOpen }}
    >
      <Button variant="primary" data-testid="private-share-button">
        <LockIcon /> 分享
      </Button>
    </Menu>
  );
}

function PrivateShareDialog({
  page,
  account,
  requestSync,
  cache,
  path,
  api,
  prepareShareWorkspace,
  workspaceId,
}: {
  page: Store;
  account: string;
  requestSync: () => void;
  cache: Map<string, ShareInfo | null>;
  path: string;
  api: NonNullable<ContextType<typeof PrivateR2Context>>['shareRequest'];
  prepareShareWorkspace: (workspaceId: string) => Promise<void>;
  workspaceId: string;
}) {
  const docs = useService(DocsService);
  const editorSettings = useService(EditorSettingService).editorSetting;
  const autoState = useSyncExternalStore(
    subscribeShareUpdateState,
    () => getShareUpdateState(account, workspaceId, page.id),
    () => 'waiting'
  );
  const [share, setShare] = useState<ShareInfo | null | undefined>(() =>
    cache.get(path)
  );
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [passwordMode, setPasswordMode] = useState<'keep' | 'none' | 'set'>(
    'none'
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setLoadFailed(false);
    void prepareShareWorkspace(workspaceId)
      .then(() => api<ShareInfo | null>(path))
      .then(
        value => {
          if (current) {
            cache.set(path, value);
            setShare(value);
            setLoading(false);
            setError('');
            setPasswordMode(value?.passwordRequired ? 'keep' : 'none');
          }
        },
        reason => {
          if (current) {
            setError(
              reason instanceof Error ? reason.message : '无法读取分享设置'
            );
            setLoading(false);
            setLoadFailed(true);
          }
        }
      );
    return () => {
      current = false;
    };
  }, [api, cache, path, loadAttempt, prepareShareWorkspace, workspaceId]);

  const link = share
    ? new URL(
        `${environment.subPath.replace(/\/$/, '')}/shared/${share.id}`,
        window.location.origin
      ).href
    : '';

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || loading || loadFailed || share === undefined) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const shouldPublish =
        !share ||
        (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') !==
          'password';
      const next = await api<ShareInfo>(path, shouldPublish ? 'PUT' : 'PATCH', {
        ...(shouldPublish
          ? await buildShareBundle({
              page,
              rootId: page.id,
              workspaceId,
              docs,
              editorFont: editorSettings.settings$.value,
            })
          : {}),
        ...(passwordMode === 'set'
          ? { password }
          : passwordMode === 'none'
            ? { password: null }
            : {}),
      });
      cache.set(path, next);
      setShare(next);
      setPassword('');
      setPasswordMode(next.passwordRequired ? 'keep' : 'none');
      if (shouldPublish) {
        setShareUpdateState(account, workspaceId, page.id, 'waiting');
        requestSync();
      }
      setNotice(shouldPublish ? '页面已发布' : '分享密码已更新');
    } catch (reason) {
      setError(
        reason instanceof ShareSyncPending
          ? '关联内容正在同步，请稍后重试'
          : reason instanceof Error
            ? reason.message
            : '无法保存分享，请重试'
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
      cache.set(path, null);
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
    <Tabs.Root defaultValue="share" className={menuStyles.containerStyle}>
      <Tabs.List className={menuStyles.tabList}>
        <Tabs.Trigger value="share" className={menuStyles.tab}>
          分享
        </Tabs.Trigger>
        {!BUILD_CONFIG.isMobileEdition && (
          <Tabs.Trigger value="export" className={menuStyles.tab}>
            导出
          </Tabs.Trigger>
        )}
      </Tabs.List>
      <Tabs.Content value="share">
        <p className={styles.description}>
          发布只读快照。正文、日历和看板中的关联文档也会随此链接分享；同步后自动更新。
        </p>
        {share && (
          <p className={styles.description} role="status">
            {autoState === 'synced'
              ? '分享内容已更新'
              : autoState === 'error'
                ? '分享更新失败，系统将自动重试'
                : autoState === 'updating'
                  ? '正在更新分享内容…'
                  : '等待文档同步后自动更新分享…'}
          </p>
        )}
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
          <form
            onSubmit={event => {
              save(event).catch(console.error);
            }}
            className={accessForm}
          >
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
                  setShowPassword(false);
                }}
                disabled={busy || loading || loadFailed}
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
                <span className={styles.passwordField}>
                  <input
                    className={styles.passwordInput}
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={event => setPassword(event.currentTarget.value)}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    maxLength={256}
                    disabled={busy || loading || loadFailed}
                  />
                  <button
                    className={styles.passwordToggle}
                    type="button"
                    onClick={() => setShowPassword(value => !value)}
                    aria-label={showPassword ? '隐藏密码' : '显示密码'}
                    title={showPassword ? '隐藏密码' : '显示密码'}
                    aria-pressed={showPassword}
                    disabled={busy || loading || loadFailed}
                  >
                    {showPassword ? <InvisibleIcon /> : <ViewIcon />}
                  </button>
                </span>
              </label>
            )}
            <div className={formActions}>
              {!share && (
                <button
                  type="submit"
                  data-primary="true"
                  disabled={busy || loading || loadFailed}
                >
                  发布页面
                </button>
              )}
              {share &&
                passwordMode !== 'keep' &&
                (share.passwordRequired || passwordMode === 'set') && (
                  <button
                    type="submit"
                    value="password"
                    disabled={busy || loading || loadFailed}
                  >
                    只保存密码设置
                  </button>
                )}
              {share && !confirmRevoke && (
                <button
                  type="button"
                  onClick={() => setConfirmRevoke(true)}
                  disabled={busy || loading || loadFailed}
                >
                  取消分享
                </button>
              )}
              {share && confirmRevoke && (
                <>
                  <button
                    type="button"
                    onClick={() => void revoke()}
                    disabled={busy || loading || loadFailed}
                  >
                    确认让原链接失效
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmRevoke(false)}
                    disabled={busy || loading || loadFailed}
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
        {loadFailed && share !== undefined && (
          <Button
            onClick={() => {
              setError('');
              setLoadAttempt(value => value + 1);
            }}
          >
            重试
          </Button>
        )}
      </Tabs.Content>
      {!BUILD_CONFIG.isMobileEdition && (
        <Tabs.Content value="export">
          <ShareExport />
        </Tabs.Content>
      )}
    </Tabs.Root>
  );
}
