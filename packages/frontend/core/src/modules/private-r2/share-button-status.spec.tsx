// @vitest-environment happy-dom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { Doc as YDoc } from 'yjs';
import { PrivateR2Context } from './context';
import { setShareUpdateState } from './share-update-status';

vi.mock('@toeverything/infra', async importOriginal => ({
  ...(await importOriginal<typeof import('@toeverything/infra')>()),
  useService: () => ({}),
}));
vi.mock('@affine/component', () => ({
  Tabs: {
    Root: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
    List: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
    Trigger: ({ children }: React.PropsWithChildren) => (
      <button>{children}</button>
    ),
    Content: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  },
}));
vi.mock('@affine/component/ui/button', () => ({
  Button: ({
    children,
    ...props
  }: React.PropsWithChildren<
    React.ButtonHTMLAttributes<HTMLButtonElement>
  >) => <button {...props}>{children}</button>,
}));
vi.mock('@affine/component/ui/menu', () => ({
  Menu: ({
    children,
    items,
  }: React.PropsWithChildren<{ items: React.ReactNode }>) => (
    <div>
      {children}
      {items}
    </div>
  ),
}));
vi.mock('@affine/core/modules/share-menu/view/share-menu/share-export', () => ({
  ShareExport: () => null,
}));
vi.mock('@blocksuite/icons/rc', () => ({
  LockIcon: () => null,
  InvisibleIcon: () => null,
  ViewIcon: () => null,
}));
import { PrivateShareButton } from './share-button';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

test('shows share update status without asking the owner to manually republish', async () => {
  const ydoc = new YDoc();
  const requestSync = vi.fn();
  const value = {
    account: { login: 'status-test', name: 'Alice' },
    prepareShareWorkspace: vi.fn().mockResolvedValue(undefined),
    shareRequest: vi
      .fn()
      .mockResolvedValue({ id: '123', passwordRequired: false }),
    requestSync,
    getSharedSource: vi.fn(),
    syncReady: true,
    syncLabel: '',
    syncMessage: '',
    logout: vi.fn(),
    logoutError: '',
  } as unknown as NonNullable<React.ContextType<typeof PrivateR2Context>>;
  const page = {
    id: 'doc1',
    spaceDoc: ydoc,
  } as unknown as import('@blocksuite/affine/store').Store;
  render(
    <PrivateR2Context.Provider value={value}>
      <PrivateShareButton page={page} workspaceId="work1" />
    </PrivateR2Context.Provider>
  );
  await screen.findByText('等待文档同步后自动更新分享…');
  expect(screen.queryByText('立即更新')).toBeNull();
  expect(screen.getByText('导出')).toBeTruthy();
  expect(screen.queryByText('任何人')).toBeNull();
  expect(screen.queryByText('可查看')).toBeNull();
  act(() => setShareUpdateState('status-test', 'work1', 'doc1', 'synced'));
  expect(screen.getByText('分享内容已更新')).toBeTruthy();
  act(() => ydoc.getText('x').insert(0, 'edit'));
  expect(screen.getByText('等待文档同步后自动更新分享…')).toBeTruthy();
  await waitFor(() => expect(requestSync).toHaveBeenCalledOnce());
  ydoc.destroy();
});
