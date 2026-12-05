export interface FolderPasswordNode {
  id: string;
  type: string;
  data: string;
  parentId?: string | null;
  editProtection?: string | null;
}

export function getDocumentFolderLocks(
  nodes: readonly FolderPasswordNode[],
  docId: string
) {
  const byId = new Map(nodes.map(node => [node.id, node]));
  const locks = new Map<string, FolderPasswordNode>();
  for (const link of nodes) {
    if (link.type !== 'doc' || link.data !== docId) continue;
    const visited = new Set<string>();
    const ancestors: FolderPasswordNode[] = [];
    let id = link.parentId;
    while (id && !visited.has(id)) {
      visited.add(id);
      const folder = byId.get(id);
      if (!folder || folder.type !== 'folder') break;
      if (folder.editProtection) ancestors.push(folder);
      id = folder.parentId;
    }
    for (const folder of ancestors.reverse()) locks.set(folder.id, folder);
  }
  return [...locks.values()];
}

const encode = new TextEncoder();
export const validFolderPassword = (password: string) =>
  password.length >= 8 && encode.encode(password).length <= 256;

async function derive(password: string, salt: string) {
  if (!globalThis.crypto?.subtle)
    throw new Error('请通过 HTTPS 或 localhost 使用文件夹密码');
  const key = await crypto.subtle.importKey(
    'raw',
    encode.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const result = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: encode.encode(salt),
      iterations: 100_000,
    },
    key,
    256
  );
  return Array.from(new Uint8Array(result), byte =>
    byte.toString(16).padStart(2, '0')
  ).join('');
}

export async function createFolderVerifier(password: string) {
  if (!validFolderPassword(password))
    throw new Error('密码至少需要 8 个字符，最多 256 字节');
  if (!globalThis.crypto?.subtle)
    throw new Error('请通过 HTTPS 或 localhost 使用文件夹密码');
  const salt = crypto.randomUUID();
  return salt + '.' + (await derive(password, salt));
}

export async function verifyFolderPassword(password: string, verifier: string) {
  if (
    !validFolderPassword(password) ||
    !/^[0-9a-f-]{36}\.[0-9a-f]{64}$/.test(verifier)
  )
    return false;
  const [salt, expected] = verifier.split('.');
  const hash = await derive(password, salt);
  let difference = 0;
  for (let i = 0; i < hash.length; i++)
    difference |= hash.charCodeAt(i) ^ expected.charCodeAt(i);
  return difference === 0;
}
