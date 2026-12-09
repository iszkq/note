import {
  isMigrationSection,
  migrateWorkspace,
} from './workspace-migration.mjs';
import { maxLiveDocumentBytes } from './live-share.mjs';
import { createQslHandler } from './qsl.mjs';
import { accountPreferences } from './preferences.mjs';
import {
  compactLegacyShareSnapshots,
  createShareHandler,
  shareListMetadata,
  shareMediaIds,
} from './shares.mjs';
import {
  accountStorageLogin,
  createSelfAccountHandler,
  findAccount,
  storageBreakdown,
  storageUsage,
} from './self-account.mjs';

const jsonLimit = 16 * 1024;
const docLimit = 16 * 1024 * 1024;
const blobLimit = 64 * 1024 * 1024;
const passwordHashIterations = 100_000;
const legacyPasswordHashIterations = 310_000;
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const validLogin = value =>
  typeof value === 'string' && /^[a-z0-9][a-z0-9_.-]{2,63}$/.test(value);
const validPassword = value =>
  typeof value === 'string' &&
  value.length >= 8 &&
  encoder.encode(value).length <= 256;
const validName = value =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= 100;
const validWorkspace = value => /^[a-zA-Z0-9_-]{1,100}$/.test(value ?? '');
const validObjectId = value =>
  Boolean(
    value &&
    encoder.encode(value).length <= 200 &&
    !/[\u0000-\u001f]/.test(value)
  );
const loginAttempts = new Map();
let pendingLogins = 0;
const accountKey = login => `accounts/${login}.json`;
const dataPrefix = account => `data/${account.id}/`;
const registryPrefix = account => `workspaces/${account.id}/`;
const workspacePrefix = (account, id) => `${dataPrefix(account)}${id}/`;
const encodeId = value => {
  const bytes = encoder.encode(value);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
};
const decodeId = value => {
  const base64 = value.replaceAll('-', '+').replaceAll('_', '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  return decoder.decode(Uint8Array.from(binary, char => char.charCodeAt(0)));
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function reject(status, message) {
  throw new HttpError(status, message);
}

function json(value, status = 200, headers = {}) {
  const responseHeaders = new Headers(headers);
  responseHeaders.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(value), {
    status,
    headers: responseHeaders,
  });
}

function empty(status = 204, headers = {}) {
  return new Response(null, { status, headers: new Headers(headers) });
}

function publicAccount({ id, login, name, role, enabled, createdAt }) {
  return { id, login, name, role, enabled, createdAt };
}

async function passwordHash(
  password,
  salt = crypto.getRandomValues(new Uint8Array(16)),
  iterations = passwordHashIterations
) {
  const encodedSalt =
    typeof salt === 'string'
      ? salt
      : [...salt].map(byte => byte.toString(16).padStart(2, '0')).join('');
  const saltBytes = Uint8Array.from(encodedSalt.match(/.{2}/g) ?? [], byte =>
    Number.parseInt(byte, 16)
  );
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes, iterations },
    key,
    512
  );
  return {
    algorithm: 'pbkdf2-sha256',
    iterations,
    salt: encodedSalt,
    hash: [...new Uint8Array(bits)]
      .map(byte => byte.toString(16).padStart(2, '0'))
      .join(''),
  };
}

async function checkPassword(password, account) {
  if (!account || account.password.algorithm !== 'pbkdf2-sha256') {
    await passwordHash(password, '00000000000000000000000000000000');
    return false;
  }
  const expected = await passwordHash(
    password,
    account.password.salt,
    account.password.iterations ?? legacyPasswordHashIterations
  );
  const left = encoder.encode(expected.hash);
  const right = encoder.encode(account.password.hash);
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index++)
    difference |= left[index] ^ right[index];
  return difference === 0;
}

async function newAccount(login, name, password, role) {
  return {
    id: crypto.randomUUID(),
    login,
    name: name.trim(),
    role,
    enabled: true,
    createdAt: new Date().toISOString(),
    version: crypto.randomUUID(),
    password: await passwordHash(password),
  };
}

async function hmacKey(secret) {
  if (!secret || encoder.encode(secret).length < 32)
    throw new Error('AFFINE_SESSION_SECRET must be at least 32 bytes');
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

function cookie(value, seconds, secure) {
  return `affine_private=${value}; Max-Age=${seconds}; Path=/; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`;
}

function parseCookie(request) {
  return request.headers
    .get('Cookie')
    ?.match(/(?:^|;\s*)affine_private=([A-Za-z0-9_.-]+)/)?.[1];
}

async function createSessions(secret, secure) {
  const key = await hmacKey(secret);
  const sign = async payload => {
    const bytes = await crypto.subtle.sign(
      'HMAC',
      key,
      encoder.encode(payload)
    );
    return btoa(String.fromCharCode(...new Uint8Array(bytes)))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replace(/=+$/, '');
  };
  return {
    async login(account) {
      const payload = encodeId(
        JSON.stringify({
          login: accountStorageLogin(account),
          version: account.version,
          expires: Date.now() + 7 * 24 * 60 * 60 * 1000,
        })
      );
      return cookie(
        `${payload}.${await sign(payload)}`,
        7 * 24 * 60 * 60,
        secure
      );
    },
    logout() {
      return cookie('', 0, secure);
    },
    async account(store, request) {
      const token = parseCookie(request);
      const [payload, signature, extra] = token?.split('.') ?? [];
      if (!payload || !signature || extra || payload.length > 1024) return null;
      if ((await sign(payload)) !== signature) return null;
      let session;
      try {
        session = JSON.parse(decodeId(payload));
      } catch {
        return null;
      }
      if (!validLogin(session.login) || session.expires <= Date.now())
        return null;
      const account = (await getJson(store, accountKey(session.login)))?.value;
      return account?.enabled && account.version === session.version
        ? account
        : null;
    },
  };
}

async function getJson(bucket, key) {
  const object = await bucket.get(key);
  if (!object) return null;
  return {
    value: JSON.parse(await object.text()),
    etag: object.etag,
  };
}

async function putJson(bucket, key, value, etag) {
  const onlyIf =
    etag === null
      ? { etagDoesNotMatch: '*' }
      : etag
        ? { etagMatches: etag }
        : undefined;
  const result = await bucket.put(key, JSON.stringify(value), {
    httpMetadata: { contentType: 'application/json' },
    ...(onlyIf && { onlyIf }),
  });
  return result?.etag ?? null;
}

async function list(bucket, prefix) {
  const result = [];
  let cursor;
  do {
    const page = await bucket.list({ prefix, cursor, limit: 1000 });
    result.push(...page.objects);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return result;
}

async function clear(bucket, prefix) {
  for (const { key } of await list(bucket, prefix)) await bucket.delete(key);
}

async function readBody(request, limit) {
  const length = Number(request.headers.get('Content-Length'));
  if (length > limit) reject(413, '请求内容太大');
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > limit) reject(413, '请求内容太大');
  return bytes;
}

async function jsonBody(request, limit = jsonLimit) {
  let value;
  try {
    value = JSON.parse(decoder.decode(await readBody(request, limit)));
  } catch (error) {
    if (error instanceof HttpError) throw error;
    reject(400, '请求内容无效');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value))
    reject(400, '请求内容无效');
  return value;
}

function download(object, filename, attachment = false) {
  if (!object) reject(404, '文件不存在');
  const headers = new Headers({
    'Content-Type':
      object.httpMetadata?.contentType || 'application/octet-stream',
    'Content-Length': String(object.size),
    'Content-Disposition': `${attachment ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(filename)}`,
    ETag: object.httpEtag,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  if (!attachment)
    headers.set(
      'X-Affine-Blob-Type',
      object.httpMetadata?.contentType || 'application/octet-stream'
    );
  return new Response(object.body, { headers });
}

async function ensureAdmin(bucket, env) {
  if (!env.AFFINE_ADMIN_LOGIN && !env.AFFINE_ADMIN_PASSWORD) return;
  const login = env.AFFINE_ADMIN_LOGIN?.trim().toLowerCase();
  const password = env.AFFINE_ADMIN_PASSWORD;
  const name = env.AFFINE_ADMIN_NAME || login;
  if (!validLogin(login) || !validPassword(password) || !validName(name))
    throw new Error('管理员初始化配置无效，请检查账号、密码和显示名设置');
  const key = accountKey(login);
  const get = key => getJson(bucket, key);
  const existing = await get(key);
  const primaryKey = existing?.value.aliasFor
    ? accountKey(existing.value.aliasFor)
    : key;
  const record = primaryKey === key ? existing : await get(primaryKey);
  if (existing && !record?.value.id) throw new Error('管理员初始化账号不可用');
  if (record) {
    if (record.value.role !== 'admin')
      throw new Error('初始化账号已存在，但该账号不是管理员');
    if (record.value.password.algorithm !== 'pbkdf2-sha256') {
      const upgraded = {
        ...record.value,
        password: await passwordHash(password),
        version: crypto.randomUUID(),
      };
      await putJson(bucket, primaryKey, upgraded, record.etag);
    }
    return;
  }
  const account = await newAccount(login, name, password, 'admin');
  await putJson(bucket, key, account, null);
}

const selfAccount = createSelfAccountHandler({
  reject,
  accountKey,
  validLogin,
  validName,
  validPassword,
  checkPassword,
  passwordHash,
});
const shares = createShareHandler({
  reject,
  accountKey,
  workspacePrefix,
  registryPrefix,
  encodeId,
});

const qsl = createQslHandler({ reject });

export async function createPagesHandler({ request, env }) {
  const headers = new Headers({
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  if (request.method === 'GET' && url.pathname === '/health')
    return json({ ok: true }, 200, headers);
  if (origin && origin !== url.origin)
    return json({ error: '来源不允许' }, 403, headers);
  if (request.method === 'OPTIONS') {
    if (origin !== url.origin)
      return json({ error: '来源不允许' }, 403, headers);
    headers.set('Access-Control-Allow-Origin', url.origin);
    headers.set('Access-Control-Allow-Credentials', 'true');
    headers.set(
      'Access-Control-Allow-Methods',
      'GET, POST, PATCH, PUT, DELETE, OPTIONS'
    );
    headers.set(
      'Access-Control-Allow-Headers',
      'Content-Type, If-Match, If-None-Match, X-Affine-Account, X-Qsl-Token'
    );
    headers.set('Access-Control-Max-Age', '600');
    return empty(204, headers);
  }
  if (origin) {
    headers.set('Access-Control-Allow-Origin', url.origin);
    headers.set('Access-Control-Allow-Credentials', 'true');
    headers.set('Access-Control-Expose-Headers', 'ETag, X-Affine-Blob-Type');
    headers.set('Vary', 'Origin');
  }
  if (!env.AFFINE_BUCKET || !env.AFFINE_SESSION_SECRET)
    return json({ error: '服务配置不完整' }, 500, headers);
  if (request.method !== 'GET' && origin !== url.origin)
    return json({ error: '来源不允许' }, 403, headers);

  try {
    const bucket = env.AFFINE_BUCKET;
    await ensureAdmin(bucket, env);
    const sessions = await createSessions(
      env.AFFINE_SESSION_SECRET,
      url.protocol === 'https:'
    );
    const parts = url.pathname
      .split('/')
      .slice(1)
      .map(value => {
        try {
          return decodeURIComponent(value);
        } catch {
          reject(400, '路径无效');
        }
      });
    const [root, group, target, section, item, ...rest] = parts;
    const method = request.method;
    if (rest.length || root !== 'v1') reject(404, '接口不存在');

    if (group === 'qsl') {
      return json(await qsl({
        method,
        id: target,
        action: section,
        extra: item !== undefined,
        get: key => getJson(bucket, key),
        put: (key, value, etag) => putJson(bucket, key, value, etag),
        readJson: () => jsonBody(request, 2048),
        getAccount: () => sessions.account(bucket, request),
        token: request.headers.get('X-Qsl-Token'),
      }), 200, headers);
    }

    if (method === 'POST' && url.pathname === '/v1/login') {
      const input = await jsonBody(request);
      const login =
        typeof input.login === 'string' ? input.login.trim().toLowerCase() : '';
      if (!validLogin(login) || !validPassword(input.password))
        reject(401, '账号或密码不正确');
      const now = Date.now();
      for (const [key, attempt] of loginAttempts) {
        if (attempt.until <= now) loginAttempts.delete(key);
      }
      const attempt = loginAttempts.get(login) ?? {
        count: 0,
        until: now + 60_000,
      };
      if (
        attempt.count >= 10 ||
        pendingLogins >= 4 ||
        loginAttempts.size >= 2048
      )
        reject(429, '尝试次数过多，请稍后再试');
      pendingLogins++;
      attempt.count++;
      loginAttempts.set(login, attempt);
      try {
        const account = (
          await findAccount(key => getJson(bucket, key), accountKey, login)
        )?.value;
        if (!(await checkPassword(input.password, account)) || !account.enabled)
          reject(401, '账号或密码不正确');
        loginAttempts.delete(login);
        headers.set('Set-Cookie', await sessions.login(account));
        return json(publicAccount(account), 200, headers);
      } finally {
        pendingLogins--;
      }
    }

    const get = key => getJson(bucket, key);
    const put = (key, value, etag) => putJson(bucket, key, value, etag);
    const remove = key => bucket.delete(key);
    const read = limit => jsonBody(request, limit);
    const getLiveDoc = async key => {
      const object = await bucket.get(key);
      if (!object) return null;
      if (object.size > maxLiveDocumentBytes) {
        await object.body.cancel();
        return null;
      }
      return new Uint8Array(await new Response(object.body).arrayBuffer());
    };
    if (group === 'shared' && target && section === undefined)
      return json(
        await shares.visit({
          get,
          read,
          getLiveDoc,
          method,
          id: target,
          native: url.searchParams.get('native') === '1',
        }),
        200,
        headers
      );
    if (
      group === 'shared' &&
      target &&
      section === 'documents' &&
      item?.startsWith('~') &&
      validObjectId(item.slice(1))
    )
      return json(
        await shares.visit({
          get,
          read,
          getLiveDoc,
          method,
          id: target,
          childId: item.slice(1),
          native: url.searchParams.get('native') === '1',
        }),
        200,
        headers
      );
    if (
      group === 'shared' &&
      target &&
      section === 'media' &&
      validObjectId(item)
    ) {
      const object = await shares.visit({
        get,
        read,
        getLiveDoc,
        method,
        id: target,
        mediaId: item,
        mediaDoc: url.searchParams.get('document'),
        getObject: async key => {
          const result = await bucket.get(key);
          return result
            ? { body: result.body, type: result.httpMetadata?.contentType }
            : null;
        },
      });
      headers.set(
        'Content-Type',
        object.attachment ? 'application/octet-stream' : object.type
      );
      headers.set('X-Affine-Blob-Type', object.type);
      if (object.attachment) headers.set('Content-Disposition', 'attachment');
      return new Response(object.body, { status: 200, headers });
    }

    const account = await sessions.account(bucket, request);
    if (method === 'POST' && url.pathname === '/v1/logout') {
      if (account && request.headers.get('X-Affine-Account') !== account.id)
        reject(403, '登录账号已切换');
      headers.set('Set-Cookie', sessions.logout());
      return empty(204, headers);
    }
    if (!account) reject(401, '请登录');
    if (method === 'GET' && url.pathname === '/v1/session')
      return json(publicAccount(account), 200, headers);
    if (request.headers.get('X-Affine-Account') !== account.id)
      reject(403, '登录账号已切换');

    if (group === 'me' && !section && !item) {
      if (target === 'preferences' && (method === 'GET' || method === 'PATCH'))
        return json(await accountPreferences({ account, method, get, put, read, reject }), 200, headers);
      if (method === 'PATCH' && !target) {
        const next = await selfAccount.update({
          account,
          get,
          put,
          input: await read(),
        });
        headers.set('Set-Cookie', await sessions.login(next));
        return json(publicAccount(next), 200, headers);
      }
      if (method === 'GET' && target === 'storage-details') {
        const id = url.searchParams.get('workspace');
        if (!validWorkspace(id)) reject(400, '工作区标识无效');
        return json(
          storageBreakdown(await list(bucket, dataPrefix(account)), id),
          200,
          headers
        );
      }
      if (method === 'GET' && target === 'storage')
        return json(
          storageUsage(await list(bucket, dataPrefix(account))),
          200,
          headers
        );
    }

    if (
      group === 'admin' &&
      target === 'storage' &&
      !section &&
      !item &&
      method === 'GET'
    ) {
      if (account.role !== 'admin') reject(403, '需要管理员权限');
      return json(storageUsage(await list(bucket, 'data/')), 200, headers);
    }

    if (group === 'workspaces') {
      const registry = registryPrefix(account);
      if (!target && !section && method === 'GET') {
        const ids = [];
        for (const { key } of await list(bucket, registry)) {
          const workspace = await getJson(bucket, key);
          if (workspace?.value.active) ids.push(key.slice(registry.length));
        }
        return json(ids, 200, headers);
      }
      if (!validWorkspace(target)) reject(404, '工作区不存在');
      const prefix = workspacePrefix(account, target);
      const marker = registry + target;
      let workspace = await getJson(bucket, marker);
      if (isMigrationSection(section)) {
        return json(
          await migrateWorkspace({
            method,
            section,
            item,
            marker,
            prefix,
            target,
            workspace,
            reject,
            get,
            put,
            read,
            encodeId,
            validObjectId,
            list: prefix => list(bucket, prefix),
            clear: async prefix => {
              const keys = (await list(bucket, prefix)).map(entry => entry.key);
              for (let offset = 0; offset < keys.length; offset += 1000)
                await bucket.delete(keys.slice(offset, offset + 1000));
            },
            verifyOwner: async () => {
              const latest = (
                await get(accountKey(accountStorageLogin(account)))
              )?.value;
              if (
                latest?.id !== account.id ||
                !latest.enabled ||
                latest.version !== account.version
              )
                reject(401, '登录状态已变化，请重新登录');
            },
            writeObject: async (key, isBlob, check) => {
              const bytes = await readBody(
                request,
                isBlob ? blobLimit : docLimit
              );
              await check();
              const created = await bucket.put(key, bytes, {
                httpMetadata: {
                  contentType:
                    request.headers.get('Content-Type') ||
                    'application/octet-stream',
                },
                onlyIf: { etagDoesNotMatch: '*' },
              });
              if (!created) reject(409, '迁移文件重复');
            },
          }),
          200,
          headers
        );
      }
      if (!section && !item && method === 'PUT') {
        if (workspace && !workspace.value.active) reject(410, '工作区已删除');
        if (workspace) return empty(204, headers);
        if (await putJson(bucket, marker, { active: true }, null))
          return empty(204, headers);
        workspace = await getJson(bucket, marker);
        if (workspace?.value.active) return empty(204, headers);
        reject(410, '工作区已删除');
      }
      if (!section && !item && method === 'DELETE') {
        if (workspace?.value.active || !workspace) {
          const written = await putJson(
            bucket,
            marker,
            { active: false },
            workspace?.etag ?? null
          );
          if (!written) reject(409, '工作区状态已变化，请重试');
        }
        await clear(bucket, prefix);
        return empty(204, headers);
      }
      if (!workspace?.value.active) reject(404, '工作区不存在');
      if (section === 'shares') {
        if (!item && method === 'GET') {
          await compactLegacyShareSnapshots({
            get,
            put: (key, value, etag) => putJson(bucket, key, value, etag),
            list: prefix => list(bucket, prefix),
            prefix,
          });
          const sharePrefix = prefix + 'shares/';
          const objects = await list(bucket, sharePrefix);
          const values = await Promise.all(
            objects.map(async entry => {
              const value = (await get(entry.key))?.value;
              return value?.id
                ? {
                    docId: decodeId(entry.key.slice(sharePrefix.length)),
                    id: value.id,
                    ...(url.searchParams.get('include') === 'details'
                      ? { title: value.snapshot?.title, bytes: entry.size }
                      : {}),
                    ...(url.searchParams.get('include') === 'media'
                      ? { mediaIds: shareMediaIds(value.snapshot) }
                      : {}),
                    ...shareListMetadata(value),
                  }
                : null;
            })
          );
          return json(values.filter(Boolean), 200, headers);
        }
        if (!validObjectId(item)) reject(400, '文件标识无效');
        return json(
          await shares.manage({
            get,
            put,
            remove,
            read,
            getLiveDoc,
            getObject: async key => {
              const object = await bucket.head(key);
              return object ? { etag: object.httpEtag } : null;
            },
            method,
            owner: account,
            workspace: target,
            doc: item,
          }),
          200,
          headers
        );
      }
      if (!['docs', 'blobs', 'deleted-docs', 'deleted-blobs'].includes(section))
        reject(404, '接口不存在');
      const collection = `${prefix}${section}/`;
      if (!item && method === 'GET') {
        const objects = await list(bucket, collection);
        return json(
          objects.map(entry => ({
            key: decodeId(entry.key.slice(collection.length)),
            etag: entry.httpEtag,
            ...(url.searchParams.get('include') === 'size'
              ? { size: entry.size }
              : {}),
          })),
          200,
          headers
        );
      }
      if (!validObjectId(item)) reject(400, '文件标识无效');
      const encoded = encodeId(item);
      const key = collection + encoded;
      const deleted = `${prefix}deleted-docs/${encoded}`;
      const deletedBlob = `${prefix}deleted-blobs/${encoded}`;
      if (section === 'docs' && method === 'DELETE' && item !== target) {
        await putJson(bucket, deleted, {}, null);
        await bucket.delete(key);
        return empty(204, headers);
      }
      if (section === 'deleted-docs' || section === 'deleted-blobs')
        reject(404, '接口不存在');
      if (
        section === 'docs' &&
        (await bucket.head(deleted)) &&
        method !== 'DELETE'
      )
        reject(410, '文档已永久删除');
      if (
        section === 'blobs' &&
        (await bucket.head(deletedBlob)) &&
        method !== 'DELETE'
      )
        reject(410, '附件已永久删除');
      if (method === 'GET') {
        const object = await bucket.get(key);
        return download(object, item);
      }
      if (method === 'DELETE' && section === 'blobs') {
        await putJson(bucket, deletedBlob, {}, null);
        await bucket.delete(key);
        return empty(204, headers);
      }
      if (method === 'PUT') {
        const isBlob = section === 'blobs';
        let onlyIf;
        if (!isBlob) {
          const ifMatch = request.headers.get('If-Match');
          const ifNoneMatch = request.headers.get('If-None-Match');
          // HTTP uses a quoted ETag, while R2Conditional takes the raw value.
          const etag = ifMatch?.match(/^"([!#-~]+)"$/)?.[1];
          if (ifMatch === null && ifNoneMatch === '*') {
            onlyIf = { etagDoesNotMatch: '*' };
          } else if (etag && etag !== '*' && ifNoneMatch === null) {
            onlyIf = { etagMatches: etag };
          } else {
            reject(428, '缺少有效的写入条件');
          }
        }
        const bytes = await readBody(request, isBlob ? blobLimit : docLimit);
        if (
          !(await getJson(bucket, marker))?.value.active ||
          (section === 'docs' && (await bucket.head(deleted))) ||
          (isBlob && (await bucket.head(deletedBlob)))
        )
          reject(410, '资料已删除');
        const result = await bucket.put(key, bytes, {
          httpMetadata: {
            contentType:
              request.headers.get('Content-Type') || 'application/octet-stream',
          },
          ...(onlyIf && { onlyIf }),
        });
        if (!result && !isBlob) reject(412, '文档已更新，请重新合并');
        if (
          !(await getJson(bucket, marker))?.value.active ||
          (!isBlob && (await bucket.head(deleted))) ||
          (isBlob && (await bucket.head(deletedBlob)))
        ) {
          await bucket.delete(key);
          reject(410, '资料已删除');
        }
        if (result) headers.set('ETag', result.httpEtag);
        return empty(204, headers);
      }
      reject(404, '接口不存在');
    }

    if (group === 'admin' && target === 'accounts') {
      if (account.role !== 'admin') reject(403, '需要管理员权限');
      if (!section && !item && method === 'GET') {
        const accounts = await list(bucket, 'accounts/');
        const values = await Promise.all(
          accounts.map(({ key }) => getJson(bucket, key))
        );
        return json(
          values
            .filter(entry => entry?.value.id)
            .map(entry => publicAccount(entry.value)),
          200,
          headers
        );
      }
      if (!section && !item && method === 'POST') {
        const input = await jsonBody(request);
        const login =
          typeof input.login === 'string'
            ? input.login.trim().toLowerCase()
            : '';
        if (
          !validLogin(login) ||
          !validName(input.name) ||
          !validPassword(input.password)
        )
          reject(400, '账号、显示名或密码格式无效');
        const created = await newAccount(
          login,
          input.name,
          input.password,
          'user'
        );
        if (!(await putJson(bucket, accountKey(login), created, null)))
          reject(409, '账号已存在');
        return json(publicAccount(created), 201, headers);
      }
      if (!validLogin(section)) reject(404, '账号不存在');
      const record = await findAccount(get, accountKey, section);
      if (!record) reject(404, '账号不存在');
      const key = record.key;
      const user = record.value;
      if (!item && method === 'PATCH') {
        const input = await jsonBody(request);
        const { name, password, enabled } = input;
        if (
          (name !== undefined && !validName(name)) ||
          (password !== undefined && !validPassword(password)) ||
          (enabled !== undefined && typeof enabled !== 'boolean')
        )
          reject(400, '账号信息无效');
        if (user.role === 'admin' && enabled === false)
          reject(409, '管理员账号不能通过此接口停用');
        if (enabled && user.cleanup?.length)
          reject(409, '请先完成云端资料清理');
        if (name !== undefined) user.name = name.trim();
        if (password !== undefined)
          user.password = await passwordHash(password);
        if (enabled !== undefined) user.enabled = enabled;
        if (password !== undefined || enabled !== undefined)
          user.version = crypto.randomUUID();
        if (!(await putJson(bucket, key, user, record.etag)))
          reject(409, '账号已更新，请重试');
        return json(publicAccount(user), 200, headers);
      }
      if (item === 'data' && method === 'GET') {
        const prefix = dataPrefix(user);
        const objects = [
          ...(await list(bucket, prefix)).map(entry => ({
            ...entry,
            path: entry.key.slice(prefix.length),
          })),
          ...(await list(bucket, registryPrefix(user))).map(entry => ({
            ...entry,
            path: `${entry.key.slice(registryPrefix(user).length)}/workspace.json`,
          })),
        ].filter(
          entry =>
            !entry.path.includes('/deleted-blobs/') &&
            !entry.path.includes('/deleted-docs/')
        );
        const downloadPath = url.searchParams.get('object');
        if (downloadPath !== null) {
          const object = objects.find(entry => entry.path === downloadPath);
          if (!object) reject(404, '文件不存在');
          const name =
            downloadPath.split('/').length === 3
              ? decodeId(downloadPath.split('/')[2])
              : downloadPath.replaceAll('/', '-');
          return download(await bucket.get(object.key), name, true);
        }
        return json(
          {
            bytes: objects.reduce((total, object) => total + object.size, 0),
            objects: objects.map(object => ({
              key: object.path,
              size: object.size,
              name:
                object.path.split('/').length === 3
                  ? decodeId(object.path.split('/')[2])
                  : object.path,
            })),
          },
          200,
          headers
        );
      }
      if (item === 'data' && method === 'DELETE') {
        if (user.enabled) reject(409, '请先停用账号');
        const replacement = {
          ...user,
          cleanup: [...new Set([...(user.cleanup ?? []), user.id])],
          version: crypto.randomUUID(),
          id: crypto.randomUUID(),
        };
        if (!(await putJson(bucket, key, replacement, record.etag)))
          reject(409, '账号已更新，请重试');
        for (const id of replacement.cleanup) {
          await clear(bucket, registryPrefix({ id }));
          await clear(bucket, dataPrefix({ id }));
        }
        const latest = await getJson(bucket, key);
        if (latest?.value.id === replacement.id) {
          delete latest.value.cleanup;
          await putJson(bucket, key, latest.value, latest.etag);
        }
        return empty(204, headers);
      }
    }
    reject(404, '接口不存在');
  } catch (error) {
    if (!(error instanceof HttpError)) {
      console.error(
        'AFFiNE Pages API request failed',
        request.method,
        url.pathname,
        error?.name,
        error?.message
      );
    }
    return json(
      { error: error instanceof HttpError ? error.message : '服务暂时不可用' },
      error instanceof HttpError ? error.status : 500,
      headers
    );
  }
}
