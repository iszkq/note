// @vitest-environment happy-dom
import { render, waitFor, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { applyUpdate, Doc as YDoc, encodeStateAsUpdate } from 'yjs';
import { PrivateR2Context } from './context';
import {
  getShareUpdateState,
  setShareUpdateState,
} from './share-update-status';

const presentationKey = createHash('sha256')
  .update(JSON.stringify([['doc-1', '', false, null]]))
  .digest('hex');

const fixture = vi.hoisted(() => ({
  editor: { editorSetting: { settings$: { value: {} } } },
  workspace: { id: 'work-1' },
  docs: {
    open: vi.fn(),
    loaded: vi.fn(() => null),
    list: { doc$: vi.fn((_id: string): { value?: object } => ({})) },
  },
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
vi.mock('@affine/core/modules/editor-setting', () => ({
  EditorSettingService: class EditorSettingService {},
}));
vi.mock('@toeverything/infra', () => ({
  useService: (type: { name: string }) =>
    type.name === 'WorkspaceService'
      ? { workspace: fixture.workspace }
      : type.name === 'EditorSettingService'
        ? fixture.editor
        : fixture.docs,
}));
vi.mock('./share-snapshot', () => ({ createSharedSnapshot: fixture.snapshot }));
import { AutoRefreshPrivateShares } from './auto-refresh-shares';

afterEach(() => {
  cleanup();
  fixture.docs.list.doc$.mockReset();
  fixture.docs.list.doc$.mockReturnValue({});
  fixture.snapshot.mockReset();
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
        autoSnapshot: {
          title: 'Title',
          html: '<p>updated</p>',
          presentationKey,
        },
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
              snapshotVersion: 6,
              presentationKey,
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
              snapshotVersion: 6,
              presentationKey,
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
              snapshotVersion: 6,
              presentationKey,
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

test.each(['child', 'font'])(
  'rebuilds an unchanged root when only the %s changes',
  async change => {
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      value: false,
    });
    const root = new YDoc();
    const child = new YDoc();
    root.getMap('blocks').set('title', 'Root');
    child.getMap('blocks').set('title', 'Child');
    const rootStore = {
      id: 'root',
      meta: { title: 'Root' },
      workspace: {
        meta: {
          docMetas: [{ id: 'root' }, { id: 'child' }, { id: 'unrelated' }],
        },
      },
    };
    const childStore = { id: 'child', meta: { title: 'Child' } };
    const currentChildFont = {
      family: 'Sans',
      ...(change === 'font' ? { page: 'hanchan-fangkai' } : {}),
    };
    fixture.docs.list.doc$.mockImplementation(id => ({
      value: {
        meta$: { value: { title: id === 'root' ? 'Root' : 'Child' } },
        trash$: { value: false },
        getProperties: () => ({
          pageFont: id === 'child' ? currentChildFont.page : undefined,
        }),
      },
    }));
    const previousPresentation = createHash('sha256')
      .update(
        JSON.stringify([
          ['child', 'Child', false, { family: 'Sans' }],
          ['root', 'Root', false, { family: 'Sans' }],
        ])
      )
      .digest('hex');
    const release = vi.fn();
    fixture.docs.open.mockImplementation(id => ({
      release,
      doc: {
        yDoc: id === 'root' ? root : child,
        blockSuiteDoc: id === 'root' ? rootStore : childStore,
        trash$: { value: false },
        waitForSyncReady: async () => {},
      },
    }));
    fixture.snapshot.mockImplementation(async (page, options) => {
      // A root/child cycle must not export the root a second time.
      options.links.add(page.id === 'root' ? 'child' : 'root');
      return {
        title: page.meta.title,
        html: '<p>内容</p>',
        font: options.font,
      };
    });
    const childEtag = change === 'child' ? 'changed' : 'child-etag';
    const shareRequest = vi.fn(
      async (path: string, _method?: string, _body?: object) => {
        if (path.endsWith('/shares'))
          return [
            {
              docId: 'root',
              id: 'share',
              sourceEtag: 'root-etag',
              snapshotVersion: 6,
              presentationKey: previousPresentation,
              dependencies: [{ id: 'child', etag: 'child-etag' }],
            },
          ];
        if (path.endsWith('/docs'))
          return [
            { key: 'root', etag: 'root-etag' },
            { key: 'child', etag: childEtag },
          ];
        return {};
      }
    );
    const getSharedSource = vi.fn(async (_workspace: string, id: string) => ({
      bytes: encodeStateAsUpdate(id === 'root' ? root : child),
      etag: id === 'root' ? 'root-etag' : childEtag,
    }));
    const value = {
      account: { login: 'dependency-test', name: 'Owner' },
      shareRequest,
      getSharedSource,
      syncReady: true,
    } as unknown as NonNullable<React.ContextType<typeof PrivateR2Context>>;
    render(
      <PrivateR2Context.Provider value={value}>
        <AutoRefreshPrivateShares />
      </PrivateR2Context.Provider>
    );
    await waitFor(() =>
      expect(shareRequest).toHaveBeenCalledWith(
        'workspaces/work-1/shares/root',
        'PATCH',
        expect.objectContaining({
          sourceEtag: 'root-etag',
          autoSnapshot: expect.objectContaining({
            children: [
              {
                id: 'child',
                etag: childEtag,
                title: 'Child',
                html: '<p>内容</p>',
                font: currentChildFont,
              },
            ],
          }),
        })
      )
    );
    expect(fixture.docs.open.mock.calls.map(([id]) => id)).toEqual([
      'root',
      'child',
    ]);
    root.destroy();
    child.destroy();
  }
);
