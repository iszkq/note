// @vitest-environment happy-dom
import { render, waitFor, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { applyUpdate, Doc as YDoc, encodeStateAsUpdate } from 'yjs';
import { PrivateR2Context } from './context';
import {
  getShareUpdateState,
  setShareUpdateState,
} from './share-update-status';

const fixture = vi.hoisted(() => ({
  workspace: { id: 'work-1' },
  docs: { open: vi.fn(), loaded: vi.fn(() => null) },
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
              snapshotVersion: 4,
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
  test('refreshes equivalent Yjs documents even when garbage collection changes the serialized bytes', async () => {
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      value: false,
    });
    const local = new YDoc({ gc: false });
    const text = local.getText('content');
    text.insert(0, 'deleted and kept');
    text.delete(0, 8);
    const remote = new YDoc();
    applyUpdate(remote, encodeStateAsUpdate(local));
    expect(Array.from(encodeStateAsUpdate(local))).not.toEqual(
      Array.from(encodeStateAsUpdate(remote))
    );
    const release = vi.fn();
    fixture.docs.open.mockReturnValue({
      doc: {
        yDoc: local,
        waitForSyncReady: vi.fn().mockResolvedValue(undefined),
        blockSuiteDoc: { meta: { title: 'Title' } },
      },
      release,
    });
    fixture.snapshot.mockResolvedValue({ title: 'Title', html: '<p>kept</p>' });
    const shareRequest = vi.fn(async (path: string, method?: string) =>
      path.endsWith('/shares')
        ? [
            {
              docId: 'doc-1',
              id: 'share-id',
              sourceEtag: 'old',
              snapshotVersion: 4,
            },
          ]
        : path.endsWith('/docs')
          ? [{ key: 'doc-1', etag: 'new' }]
          : method === 'PATCH'
            ? {}
            : {}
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
    await waitFor(() =>
      expect(shareRequest.mock.calls.some(call => call[1] === 'PATCH')).toBe(
        true
      )
    );
    expect(release).toHaveBeenCalledOnce();
    local.destroy();
    remote.destroy();
  });
  test('does not report a share current while its open document has unsynced changes', async () => {
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      value: false,
    });
    const remote = new YDoc();
    remote.getText('text').insert(0, 'old');
    const local = new YDoc();
    applyUpdate(local, encodeStateAsUpdate(remote));
    local.getText('text').insert(3, ' new');
    const release = vi.fn();
    fixture.docs.loaded.mockReturnValue({ doc: { yDoc: local }, release });
    setShareUpdateState('alice', 'work-1', 'doc-1', 'waiting');
    const shareRequest = vi.fn(async (path: string) =>
      path.endsWith('/shares')
        ? [
            {
              docId: 'doc-1',
              id: 'share-id',
              sourceEtag: 'current',
              snapshotVersion: 4,
            },
          ]
        : [{ key: 'doc-1', etag: 'current' }]
    );
    const getSharedSource = vi.fn().mockResolvedValue({
      bytes: encodeStateAsUpdate(remote),
      etag: 'current',
    });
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
    await waitFor(() => expect(release).toHaveBeenCalledOnce());
    expect(getShareUpdateState('alice', 'work-1', 'doc-1')).toBe('waiting');
    expect(fixture.snapshot).not.toHaveBeenCalled();
    fixture.docs.loaded.mockReturnValue(null);
    local.destroy();
    remote.destroy();
  });
});
