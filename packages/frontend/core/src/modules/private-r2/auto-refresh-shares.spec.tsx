// @vitest-environment happy-dom
import { render, waitFor, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Doc as YDoc, encodeStateAsUpdate } from 'yjs';
import { PrivateR2Context } from './context';

const fixture = vi.hoisted(() => ({
  workspace: { id: 'work-1' },
  docs: { open: vi.fn() },
  snapshot: vi.fn(),
  notify: vi.fn(),
}));
vi.mock('@affine/component', () => ({ notify: { error: fixture.notify } }));
vi.mock('@affine/core/modules/doc', () => ({
  DocsService: class DocsService {},
}));
vi.mock('@affine/core/modules/workspace', () => ({
  WorkspaceService: class WorkspaceService {},
}));
vi.mock('@toeverything/infra', () => ({
  useService: (type: { name: string }) =>
    type.name === 'WorkspaceService'
      ? { workspace: fixture.workspace }
      : fixture.docs,
}));
vi.mock('./share-snapshot', () => ({ createSharedSnapshot: fixture.snapshot }));
import { AutoRefreshPrivateShares } from './auto-refresh-shares';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('automatic share refresh', () => {
  test('uploads a matching synced document once without changing its password', async () => {
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      value: false,
    });
    const ydoc = new YDoc();
    ydoc.getMap('blocks').set('test', 'version');
    const bytes = encodeStateAsUpdate(ydoc);
    const release = vi.fn();
    const doc = {
      yDoc: ydoc,
      waitForSyncReady: vi.fn().mockResolvedValue(undefined),
      blockSuiteDoc: { meta: { title: 'Title' } },
    };
    fixture.docs.open.mockReturnValue({ doc, release });
    fixture.snapshot.mockResolvedValue({
      title: 'Title',
      html: '<p>updated</p>',
    });
    const calls: Array<{ path: string; method?: string; body?: object }> = [];
    const shareRequest = vi.fn(
      async (path: string, method?: string, body?: object) => {
        calls.push({ path, method, body });
        if (path.endsWith('/shares'))
          return [{ docId: 'doc-1', id: 'share-id', sourceEtag: 'old' }];
        if (path.endsWith('/docs')) return [{ key: 'doc-1', etag: 'new' }];
        return {};
      }
    );
    const getSharedSource = vi.fn().mockResolvedValue({ bytes, etag: 'new' });
    const value = {
      account: { login: 'alice', name: 'Alice' },
      prepareShareWorkspace: vi.fn(),
      shareRequest,
      getSharedSource,
      syncReady: true,
      syncLabel: '',
      syncMessage: '',
      logout: vi.fn(),
      logoutError: '',
    } as unknown as NonNullable<React.ContextType<typeof PrivateR2Context>>;
    render(
      <PrivateR2Context.Provider value={value}>
        <AutoRefreshPrivateShares />
      </PrivateR2Context.Provider>
    );
    await waitFor(() =>
      expect(calls.find(call => call.method === 'PATCH')).toBeDefined()
    );
    expect(calls.find(call => call.method === 'PATCH')).toEqual({
      path: 'workspaces/work-1/shares/doc-1',
      method: 'PATCH',
      body: {
        shareId: 'share-id',
        sourceEtag: 'new',
        autoSnapshot: { title: 'Title', html: '<p>updated</p>' },
      },
    });
    expect(release).toHaveBeenCalledOnce();
    ydoc.destroy();
  });
  test('does not publish a document whose local state differs from R2', async () => {
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      value: false,
    });
    const local = new YDoc();
    local.getMap('blocks').set('text', 'local edits');
    const remote = new YDoc();
    remote.getMap('blocks').set('text', 'older');
    const release = vi.fn();
    fixture.docs.open.mockReturnValue({
      doc: {
        yDoc: local,
        waitForSyncReady: vi.fn().mockResolvedValue(undefined),
        blockSuiteDoc: { meta: { title: 'Title' } },
      },
      release,
    });
    const shareRequest = vi.fn(async (path: string) =>
      path.endsWith('/shares')
        ? [{ docId: 'doc-1', id: 'share-id', sourceEtag: 'old' }]
        : [{ key: 'doc-1', etag: 'new' }]
    );
    const value = {
      account: { login: 'alice', name: 'Alice' },
      prepareShareWorkspace: vi.fn(),
      shareRequest,
      getSharedSource: vi
        .fn()
        .mockResolvedValue({ bytes: encodeStateAsUpdate(remote), etag: 'new' }),
      syncReady: true,
      syncLabel: '',
      syncMessage: '',
      logout: vi.fn(),
      logoutError: '',
    } as unknown as NonNullable<React.ContextType<typeof PrivateR2Context>>;
    render(
      <PrivateR2Context.Provider value={value}>
        <AutoRefreshPrivateShares />
      </PrivateR2Context.Provider>
    );
    await waitFor(() => expect(release).toHaveBeenCalledOnce());
    expect(fixture.snapshot).not.toHaveBeenCalled();
    expect(shareRequest).toHaveBeenCalledTimes(2);
    local.destroy();
    remote.destroy();
  });
  test('does not download or regenerate an up-to-date snapshot', async () => {
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      value: false,
    });
    const shareRequest = vi.fn(async (path: string) =>
      path.endsWith('/shares')
        ? [
            {
              docId: 'doc-1',
              id: 'share-id',
              sourceEtag: 'current',
              snapshotVersion: 3,
            },
          ]
        : [{ key: 'doc-1', etag: 'current' }]
    );
    const getSharedSource = vi.fn();
    const value = {
      account: { login: 'alice', name: 'Alice' },
      prepareShareWorkspace: vi.fn(),
      shareRequest,
      getSharedSource,
      syncReady: true,
      syncLabel: '',
      syncMessage: '',
      logout: vi.fn(),
      logoutError: '',
    } as unknown as NonNullable<React.ContextType<typeof PrivateR2Context>>;
    render(
      <PrivateR2Context.Provider value={value}>
        <AutoRefreshPrivateShares />
      </PrivateR2Context.Provider>
    );
    await waitFor(() => expect(shareRequest).toHaveBeenCalledTimes(2));
    expect(getSharedSource).not.toHaveBeenCalled();
    expect(fixture.snapshot).not.toHaveBeenCalled();
  });
});
