import { describe, expect, test } from 'vitest';

import {
  createFolderVerifier,
  type FolderPasswordNode,
  getDocumentFolderLocks,
  verifyFolderPassword,
} from './folder-password';

describe('folder editing locks', () => {
  const nodes: FolderPasswordNode[] = [
    { id: 'root', type: 'folder', data: 'root', editProtection: 'first' },
    {
      id: 'child',
      type: 'folder',
      data: 'child',
      parentId: 'root',
      editProtection: 'second',
    },
    { id: 'other', type: 'folder', data: 'other', editProtection: 'third' },
    { id: 'target-link', type: 'doc', data: 'target', parentId: 'child' },
    { id: 'target-alias', type: 'doc', data: 'target', parentId: 'other' },
    { id: 'second-alias', type: 'doc', data: 'target', parentId: 'child' },
    { id: 'unprotected-folder', type: 'folder', data: 'unprotected' },
    {
      id: 'unprotected-link',
      type: 'doc',
      data: 'open',
      parentId: 'unprotected-folder',
    },
  ];

  test('applies nested locks to document IDs, including alias and direct navigation', () => {
    expect(
      getDocumentFolderLocks(nodes, 'target').map(node => node.id)
    ).toEqual(['root', 'child', 'other']);
    expect(getDocumentFolderLocks(nodes, 'open')).toEqual([]);
    expect(getDocumentFolderLocks([], 'empty-workspace')).toEqual([]);
  });

  test('handles broken paths and clears removed locks', () => {
    const changed = nodes.map(node =>
      node.id === 'root'
        ? { ...node, parentId: 'child', editProtection: '' }
        : node
    );
    expect(
      getDocumentFolderLocks(changed, 'target').map(node => node.id)
    ).toEqual(['child', 'other']);
  });

  test('stores salted verifiers and rejects a wrong password', async () => {
    const password = '正确的测试密码-1';
    const one = await createFolderVerifier(password);
    const two = await createFolderVerifier(password);
    expect(one).not.toContain(password);
    expect(one).not.toEqual(two);
    expect(await verifyFolderPassword(password, one)).toBe(true);
    expect(await verifyFolderPassword('错误的测试密码-1', one)).toBe(false);
    expect(await verifyFolderPassword(password, '')).toBe(false);
  });
});
