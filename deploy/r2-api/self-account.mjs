// Account objects keep an immutable storage key. A renamed login points at that
// key, and is only accepted if it also matches the current login on the account.
export const accountStorageLogin = account =>
  account.storageLogin ?? account.login;

export async function findAccount(get, accountKey, login) {
  const entry = await get(accountKey(login));
  if (!entry) return null;
  const key = accountKey(entry.value.aliasFor ?? login);
  const record = entry.value.aliasFor ? await get(key) : entry;
  if (!record?.value.id || record.value.login !== login) return null;
  return { ...record, key };
}

export function createSelfAccountHandler({
  reject,
  accountKey,
  validLogin,
  validName,
  validPassword,
  checkPassword,
  passwordHash,
}) {
  const attempts = new Map();
  let pending = 0;

  return {
    async update({ account, get, put, input }) {
      const login =
        typeof input.login === 'string'
          ? input.login.trim().toLowerCase()
          : undefined;
      const { currentPassword, password, name } = input;
      if (!validPassword(currentPassword)) reject(400, '请输入正确的当前密码');
      if (
        (input.login !== undefined && !validLogin(login)) ||
        (password !== undefined && !validPassword(password)) ||
        (name !== undefined && !validName(name))
      )
        reject(400, '请检查登录名、显示名和密码格式（新密码至少 8 个字符）');

      const anchor = accountStorageLogin(account);
      const key = accountKey(anchor);
      const current = await get(key);
      if (
        !current?.value.enabled ||
        current.value.version !== account.version ||
        current.value.id !== account.id
      )
        reject(401, '请重新登录');

      const now = Date.now();
      for (const [id, attempt] of attempts) {
        if (attempt.until <= now) attempts.delete(id);
      }
      const previous = attempts.get(account.id);
      const attempt = previous ?? { count: 0, until: now + 60_000 };
      if (
        attempt.count >= 8 ||
        pending >= 4 ||
        (!previous && attempts.size >= 2048)
      )
        reject(429, '尝试次数过多，请稍后再试');
      attempts.set(account.id, attempt);
      attempt.count++;
      pending++;
      try {
        if (!(await checkPassword(currentPassword, current.value)))
          reject(400, '当前密码不正确');
        attempts.delete(account.id);

        const next = { ...current.value };
        if (login && login !== next.login) {
          const aliasKey = accountKey(login);
          if (aliasKey !== key) {
            const alias = await get(aliasKey);
            if (
              alias?.value.aliasFor !== anchor &&
              (alias || !(await put(aliasKey, { aliasFor: anchor }, null)))
            )
              reject(409, '这个登录名已被使用');
          }
          next.login = login;
          next.storageLogin = anchor;
        }
        if (name !== undefined) next.name = name.trim();
        if (password !== undefined)
          next.password = await passwordHash(password);
        if (next.login !== account.login || password !== undefined)
          next.version = crypto.randomUUID();
        if (!(await put(key, next, current.etag)))
          reject(409, '账号资料已变化，请重试');
        return next;
      } finally {
        pending--;
      }
    },
  };
}

export function storageUsage(objects) {
  const usage = { bytes: 0, documents: 0, attachments: 0, shares: 0 };
  for (const object of objects) {
    const parts = object.key.split('/');
    if (parts.length !== 5) continue;
    if (parts[3] === 'docs') usage.documents++;
    else if (parts[3] === 'blobs') usage.attachments++;
    else if (parts[3] === 'shares' && object.size > 2) usage.shares++;
    else continue;
    usage.bytes += object.size;
  }
  return usage;
}

export function storageBreakdown(objects, workspaceId) {
  const empty = () => ({
    total: 0,
    documents: { bytes: 0, count: 0 },
    attachments: { bytes: 0, count: 0 },
    shares: { bytes: 0, count: 0 },
    system: { bytes: 0, count: 0 },
  });
  const account = empty();
  const workspace = empty();
  for (const { key, size } of objects) {
    const [, , id, section] = key.split('/');
    if (!Number.isSafeInteger(size) || size < 0) continue;
    const type = section === 'docs' ? 'documents' : section === 'blobs'
      ? 'attachments' : section === 'shares' && size > 2 ? 'shares' : 'system';
    for (const scope of id === workspaceId ? [account, workspace] : [account]) {
      scope.total += size;
      scope[type].bytes += size;
      scope[type].count++;
    }
  }
  return { account, workspace };
}
