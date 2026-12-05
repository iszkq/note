import { MenuItem } from '@affine/component';
import { Modal } from '@affine/component/ui/modal';
import { LiveData, useLiveData, useService } from '@toeverything/infra';
import {
  createContext,
  type FormEvent,
  type PropsWithChildren,
  useContext,
  useMemo,
  useState,
} from 'react';

import { WorkspaceDBService } from '../db';
import {
  accessForm,
  checkboxLabel,
  field,
  gate,
} from '../private-r2/access-form.css';
import {
  createFolderVerifier,
  type FolderPasswordNode,
  getDocumentFolderLocks,
  verifyFolderPassword,
} from './folder-password';

type Folders = WorkspaceDBService['db']['folders'];
type Settings = { folders: Folders; folderId: string };
const FolderSettingsContext = createContext<
  ((settings: Settings) => void) | null
>(null);

export function FolderPasswordSettingsProvider({
  children,
}: PropsWithChildren) {
  const [settings, setSettings] = useState<Settings | null>(null);
  return (
    <FolderSettingsContext.Provider value={setSettings}>
      {children}
      {settings && (
        <FolderPasswordSettings
          key={settings.folderId}
          {...settings}
          close={() => setSettings(null)}
        />
      )}
    </FolderSettingsContext.Provider>
  );
}

export function FolderPasswordMenuItem({ folderId }: { folderId: string }) {
  const folders = useService(WorkspaceDBService).db.folders;
  const open = useContext(FolderSettingsContext);
  const folder = useLiveData(
    useMemo(
      () => LiveData.from(folders.get$(folderId), folders.get(folderId)),
      [folderId, folders]
    )
  );
  if (!open || folder?.type !== 'folder') return null;
  return (
    <MenuItem
      onClick={() => open({ folders, folderId })}
      data-testid="folder-password-settings"
    >
      {folder.editProtection ? '管理编辑密码' : '设置编辑密码'}
    </MenuItem>
  );
}

function FolderPasswordSettings({
  folders,
  folderId,
  close,
}: Settings & { close: () => void }) {
  const folder = useLiveData(
    useMemo(
      () => LiveData.from(folders.get$(folderId), folders.get(folderId)),
      [folderId, folders]
    )
  );
  const [remove, setRemove] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !folder) return;
    const data = new FormData(event.currentTarget);
    const old = folder.editProtection;
    setBusy(true);
    setError('');
    try {
      if (
        old &&
        !(await verifyFolderPassword(String(data.get('current') ?? ''), old))
      )
        throw new Error('当前密码不正确');
      const next = remove
        ? ''
        : await createFolderVerifier(String(data.get('next') ?? ''));
      const latest = folders.get(folderId);
      if (!latest || latest.editProtection !== old)
        throw new Error('文件夹密码已发生变化，请重试');
      if (!folders.update(folderId, { editProtection: next }))
        throw new Error('无法保存文件夹密码');
      close();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : '无法保存密码，请重试'
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      title="文件夹编辑密码"
      onOpenChange={open => {
        if (!open && !busy) close();
      }}
    >
      {folder?.type === 'folder' ? (
        <>
          <p>
            打开「{folder.data}
            」及其子文件夹中的文档编辑器前，需要验证密码。此功能不会加密已同步或导出的数据。
          </p>
          <form onSubmit={save} className={accessForm}>
            {folder.editProtection && (
              <>
                <label className={field}>
                  当前密码{' '}
                  <input
                    type="password"
                    name="current"
                    autoComplete="current-password"
                    required
                    maxLength={256}
                    disabled={busy}
                  />
                </label>
                <label className={checkboxLabel}>
                  <input
                    type="checkbox"
                    checked={remove}
                    onChange={e => setRemove(e.currentTarget.checked)}
                    disabled={busy}
                  />{' '}
                  移除编辑密码
                </label>
              </>
            )}
            {!remove && (
              <label className={field}>
                新密码{' '}
                <input
                  type="password"
                  name="next"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={256}
                  required
                  disabled={busy}
                />
              </label>
            )}
            <div>
              <button type="submit" data-primary="true" disabled={busy}>
                {busy ? '正在保存…' : '保存设置'}
              </button>
            </div>
          </form>
        </>
      ) : (
        <p role="alert">文件夹已不存在</p>
      )}
      {error && <p role="alert">{error}</p>}
    </Modal>
  );
}

export function FolderPasswordGate({
  pageId,
  children,
}: PropsWithChildren<{ pageId: string }>) {
  if (!environment.privateR2ApiUrl) return children;
  return (
    <ProtectedEditor key={pageId} pageId={pageId}>
      {children}
    </ProtectedEditor>
  );
}

function ProtectedEditor({
  pageId,
  children,
}: PropsWithChildren<{ pageId: string }>) {
  const folders = useService(WorkspaceDBService).db.folders;
  const locks = useLiveData(
    useMemo(() => {
      const nodes = LiveData.from(folders.find$(), folders.find());
      return LiveData.computed(get => {
        // An empty folder table can be loaded without receiving a nonempty Yjs update.
        if (!get(folders.isLoaded$)) return null;
        get(nodes);
        return getDocumentFolderLocks(folders.find(), pageId);
      });
    }, [folders, pageId])
  );
  const [unlocked, setUnlocked] = useState<Record<string, string>>({});
  const lock = locks?.find(
    folder => unlocked[folder.id] !== folder.editProtection
  );
  if (!locks)
    return (
      <p role="status" style={{ padding: 24 }}>
        正在读取文件夹权限…
      </p>
    );
  if (!lock) return children;
  return (
    <FolderPasswordChallenge
      key={lock.id + ':' + lock.editProtection}
      folder={lock}
      unlock={verifier =>
        setUnlocked(previous => ({ ...previous, [lock.id]: verifier }))
      }
    />
  );
}

function FolderPasswordChallenge({
  folder,
  unlock,
}: {
  folder: FolderPasswordNode;
  unlock: (verifier: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !folder.editProtection) return;
    const password = String(
      new FormData(event.currentTarget).get('password') ?? ''
    );
    setBusy(true);
    setError('');
    try {
      if (!(await verifyFolderPassword(password, folder.editProtection)))
        throw new Error('密码不正确');
      unlock(folder.editProtection);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '验证失败，请重试');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={gate}>
      <h2>此文档的编辑已锁定</h2>
      <p>请输入「{folder.data}」的文件夹密码后打开编辑器。</p>
      <form onSubmit={submit} className={accessForm}>
        <label className={field}>
          编辑密码{' '}
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            maxLength={256}
            required
          />
        </label>
        <div>
          <button type="submit" data-primary="true" disabled={busy}>
            {busy ? '正在验证…' : '解锁编辑'}
          </button>
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
