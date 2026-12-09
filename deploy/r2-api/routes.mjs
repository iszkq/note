import {
  isMigrationSection,
  migrateWorkspace,
} from './workspace-migration.mjs';
import { maxLiveDocumentBytes } from './live-share.mjs';
import { randomUUID } from 'node:crypto';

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

import {
  accountKey,
  checkPassword,
  createSessions,
  getJson,
  newAccount,
  passwordHash,
  publicAccount,
  putJson,
  validLogin,
  validName,
  validPassword,
} from './auth.mjs';

const jsonLimit = 16 * 1024;
const docLimit = 16 * 1024 * 1024;
const blobLimit = 64 * 1024 * 1024;
const validWorkspace = value => /^[a-zA-Z0-9_-]{1,100}$/.test(value ?? '');
const validObjectId = value =>
  Boolean(
    value && Buffer.byteLength(value) <= 200 && !/[\u0000-\u001f]/.test(value)
  );
const dataPrefix = account => `data/${account.id}/`;
const registryPrefix = account => `workspaces/${account.id}/`;
const workspacePrefix = (account, id) => `${dataPrefix(account)}${id}/`;
const objectId = value => Buffer.from(value, 'utf8').toString('base64url');
const decodeId = value => Buffer.from(value, 'base64url').toString('utf8');

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function reject(status, message) {
  throw new HttpError(status, message);
}

function json(response, value, status = 200) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
  });
  response.end(JSON.stringify(value));
}

function empty(response, status = 204, headers = {}) {
  response.writeHead(status, headers);
  response.end();
}

async function body(request, limit) {
  if (Number(request.headers['content-length']) > limit)
    reject(413, '请求内容太大');
  const chunks = [];
  let length = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > limit) reject(413, '请求内容太大');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function jsonBody(request, limit = jsonLimit) {
  const bytes = await body(request, limit);
  let value;
  try {
    value = JSON.parse(bytes);
  } catch {
    reject(400, '请求内容无效');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value))
    reject(400, '请求内容无效');
  return value;
}

async function list(store, prefix) {
  const result = [];
  for await (const item of store.list(prefix)) result.push(item);
  return result;
}

function download(response, object, filename, attachment = false) {
  if (!object) reject(404, '文件不存在');
  response.writeHead(200, {
    'Content-Type': 'application/octet-stream',
    'X-Affine-Blob-Type': object.type || 'application/octet-stream',
    'Content-Length': object.bytes.byteLength,
    'Content-Disposition': `${attachment ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(filename)}`,
    ETag: object.etag,
  });
  response.end(object.bytes);
}

async function clear(store, prefix) {
  for (const { key } of await list(store, prefix)) {
    await store.delete(key);
  }
}

export function createHandler({
  store,
  origin,
  secret,
  secure,
  logger = console,
}) {
  const sessions = createSessions(secret, secure);
  const qsl = createQslHandler({ reject });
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
    encodeId: objectId,
  });
  const get = key => getJson(store, key);
  const put = (key, value, etag) => putJson(store, key, value, etag);
  const remove = key => store.delete(key);
  const loginAttempts = new Map();
  let pendingLogins = 0;

  return async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Vary', 'Origin');
    if (request.headers.origin === origin) {
      response.setHeader('Access-Control-Allow-Origin', origin);
      response.setHeader('Access-Control-Allow-Credentials', 'true');
      response.setHeader(
        'Access-Control-Expose-Headers',
        'ETag, X-Affine-Blob-Type'
      );
    }

    try {
      const method = request.method;
      const pathname = new URL(request.url, 'http://localhost').pathname;
      const [root, group, target, section, item, ...rest] = pathname
        .split('/')
        .slice(1)
        .map(value => {
          try {
            return decodeURIComponent(value);
          } catch {
            reject(400, '路径无效');
          }
        });
      if (method === 'GET' && pathname === '/health')
        return json(response, { ok: true });
      if (request.headers.origin && request.headers.origin !== origin)
        reject(403, '来源不允许');
      if (method === 'OPTIONS' && request.headers.origin === origin) {
        return empty(response, 204, {
          'Access-Control-Allow-Methods':
            'GET, POST, PATCH, PUT, DELETE, OPTIONS',
          'Access-Control-Allow-Headers':
            'Content-Type, If-Match, If-None-Match, X-Affine-Account, X-Qsl-Token',
          'Access-Control-Max-Age': '600',
        });
      }
      if (method !== 'GET' && request.headers.origin !== origin)
        reject(403, '来源不允许');
      if (rest.length || root !== 'v1') reject(404, '接口不存在');

      if (group === 'qsl') {
        return json(response, await qsl({
          method,
          id: target,
          action: section,
          extra: item !== undefined,
          get,
          put,
          readJson: () => jsonBody(request, 2048),
          getAccount: () => sessions.account(store, request),
          token: request.headers['x-qsl-token'],
        }));
      }

      if (method === 'POST' && pathname === '/v1/login') {
        const input = await jsonBody(request);
        const login =
          typeof input.login === 'string'
            ? input.login.trim().toLowerCase()
            : '';
        if (!validLogin(login) || !validPassword(input.password))
          reject(401, '账号或密码不正确');
        // Limit password derivations and count failures by login within this API process.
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
        ) {
          reject(429, '尝试次数过多，请稍后再试');
        }
        pendingLogins++;
        attempt.count++;
        loginAttempts.set(login, attempt);
        try {
          const account = (
            await findAccount(key => getJson(store, key), accountKey, login)
          )?.value;
          if (
            !(await checkPassword(input.password, account)) ||
            !account.enabled
          )
            reject(401, '账号或密码不正确');
          loginAttempts.delete(login);
          response.setHeader('Set-Cookie', sessions.login(account));
          return json(response, publicAccount(account));
        } finally {
          pendingLogins--;
        }
      }
      const read = limit => jsonBody(request, limit);
      const getLiveDoc = async key => {
        const object = await store.get(key);
        return object && object.bytes.byteLength <= maxLiveDocumentBytes
          ? object.bytes
          : null;
      };
      if (group === 'shared' && target && section === undefined)
        return json(
          response,
          await shares.visit({
            get,
            read,
            getLiveDoc,
            method,
            id: target,
            native:
              new URL(request.url, 'http://localhost').searchParams.get(
                'native'
              ) === '1',
          })
        );
      if (
        group === 'shared' &&
        target &&
        section === 'documents' &&
        item?.startsWith('~') &&
        validObjectId(item.slice(1))
      )
        return json(
          response,
          await shares.visit({
            get,
            read,
            getLiveDoc,
            method,
            id: target,
            childId: item.slice(1),
            native:
              new URL(request.url, 'http://localhost').searchParams.get(
                'native'
              ) === '1',
          })
        );
      if (
        group === 'shared' &&
        target &&
        section === 'media' &&
        validObjectId(item)
      ) {
        const mediaDoc = new URL(
          request.url,
          'http://localhost'
        ).searchParams.get('document');
        const object = await shares.visit({
          get,
          read,
          getLiveDoc,
          getObject: key => store.get(key),
          method,
          id: target,
          mediaId: item,
          mediaDoc,
        });
        return download(response, object, item, object.attachment);
      }

      const account = await sessions.account(store, request);
      if (method === 'POST' && pathname === '/v1/logout') {
        if (account && request.headers['x-affine-account'] !== account.id)
          reject(403, '登录账号已切换');
        response.setHeader('Set-Cookie', sessions.logout());
        return empty(response);
      }
      if (!account) reject(401, '请登录');
      if (method === 'GET' && pathname === '/v1/session')
        return json(response, publicAccount(account));
      if (request.headers['x-affine-account'] !== account.id)
        reject(403, '登录账号已切换');

      if (group === 'me' && !section && !item) {
        if (target === 'preferences' && (method === 'GET' || method === 'PATCH'))
          return json(response, await accountPreferences({ account, method, get, put, read, reject }));
        if (method === 'PATCH' && !target) {
          const next = await selfAccount.update({
            account,
            get,
            put,
            input: await read(),
          });
          response.setHeader('Set-Cookie', sessions.login(next));
          return json(response, publicAccount(next));
        }
        if (method === 'GET' && target === 'storage-details') {
          const id = new URL(request.url, 'http://localhost').searchParams.get(
            'workspace'
          );
          if (!validWorkspace(id)) reject(400, '工作区标识无效');
          return json(
            response,
            storageBreakdown(await list(store, dataPrefix(account)), id)
          );
        }
        if (method === 'GET' && target === 'storage')
          return json(
            response,
            storageUsage(await list(store, dataPrefix(account)))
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
        return json(response, storageUsage(await list(store, 'data/')));
      }

      if (group === 'workspaces') {
        if (!target && !section && method === 'GET') {
          const ids = [];
          for (const { key } of await list(store, registryPrefix(account))) {
            const id = key.slice(registryPrefix(account).length);
            const workspace = await getJson(store, key);
            if (workspace?.value.active) ids.push(id);
          }
          return json(response, ids);
        }
        if (!validWorkspace(target)) reject(404, '工作区不存在');
        const prefix = workspacePrefix(account, target);
        const marker = registryPrefix(account) + target;
        const workspace = await getJson(store, marker);
        if (isMigrationSection(section)) {
          return json(
            response,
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
              encodeId: objectId,
              validObjectId,
              list: prefix => list(store, prefix),
              clear: prefix => clear(store, prefix),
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
                const bytes = await body(
                  request,
                  isBlob ? blobLimit : docLimit
                );
                await check();
                const created = await store.put(key, bytes, {
                  etag: null,
                  type:
                    request.headers['content-type'] ||
                    'application/octet-stream',
                });
                if (!created) reject(409, '迁移文件重复');
              },
            })
          );
        }
        if (!section && !item && method === 'PUT') {
          if (workspace && !workspace.value.active) reject(410, '工作区已删除');
          if (workspace) return empty(response);
          if (await putJson(store, marker, { active: true }, null)) {
            const latest = (
              await getJson(store, accountKey(accountStorageLogin(account)))
            )?.value;
            if (latest?.id !== account.id) {
              await store.delete(marker);
              reject(401, '请登录');
            }
            return empty(response);
          }
          const current = await getJson(store, marker);
          if (current?.value.active) return empty(response);
          reject(410, '工作区已删除');
        }
        if (!section && !item && method === 'DELETE') {
          if (workspace?.value.active || !workspace) {
            const written = await putJson(
              store,
              marker,
              { active: false },
              workspace?.etag ?? null
            );
            if (!written) reject(409, '工作区状态已变化，请重试');
          }
          await clear(store, prefix);
          return empty(response);
        }
        if (!workspace?.value.active) reject(404, '工作区不存在');
        if (section === 'shares') {
          if (!item && method === 'GET') {
            await compactLegacyShareSnapshots({
              get,
              put,
              list: prefix => list(store, prefix),
              prefix,
            });
            const sharePrefix = prefix + 'shares/';
            const objects = await list(store, sharePrefix);
            const values = await Promise.all(
              objects.map(async entry => {
                const value = (await get(entry.key))?.value;
                return value?.id
                  ? {
                      docId: decodeId(entry.key.slice(sharePrefix.length)),
                      id: value.id,
                      ...(new URL(
                        request.url,
                        'http://localhost'
                      ).searchParams.get('include') === 'details'
                        ? { title: value.snapshot?.title, bytes: entry.size }
                        : {}),
                      ...(new URL(
                        request.url,
                        'http://localhost'
                      ).searchParams.get('include') === 'media'
                        ? { mediaIds: shareMediaIds(value.snapshot) }
                        : {}),
                      ...shareListMetadata(value),
                    }
                  : null;
              })
            );
            return json(response, values.filter(Boolean));
          }
          if (!validObjectId(item)) reject(400, '文件标识无效');
          return json(
            response,
            await shares.manage({
              get,
              put,
              remove,
              read,
              getLiveDoc,
              getObject: key => store.get(key),
              method,
              owner: account,
              workspace: target,
              doc: item,
            })
          );
        }
        if (
          section !== 'docs' &&
          section !== 'blobs' &&
          section !== 'deleted-docs' &&
          section !== 'deleted-blobs'
        )
          reject(404, '接口不存在');
        const collection = `${prefix}${section}/`;
        if (!item && method === 'GET') {
          const objects = await list(store, collection);
          return json(
            response,
            objects.map(entry => ({
              ...entry,
              key: decodeId(entry.key.slice(collection.length)),
            }))
          );
        }
        if (!validObjectId(item)) reject(400, '文件标识无效');
        const encoded = objectId(item);
        const key = collection + encoded;
        const deleted = `${prefix}deleted-docs/${encoded}`;
        const deletedBlob = `${prefix}deleted-blobs/${encoded}`;
        if (section === 'docs' && method === 'DELETE' && item !== target) {
          await putJson(store, deleted, {}, null);
          await store.delete(key);
          return empty(response);
        }
        if (section === 'deleted-docs' || section === 'deleted-blobs')
          reject(404, '接口不存在');
        if (
          section === 'docs' &&
          method !== 'DELETE' &&
          (await store.get(deleted))
        )
          reject(410, '文档已永久删除');
        if (
          section === 'blobs' &&
          method !== 'DELETE' &&
          (await store.get(deletedBlob))
        )
          reject(410, '附件已永久删除');
        if (method === 'GET')
          return download(response, await store.get(key), item);
        if (method === 'DELETE' && section === 'blobs') {
          await putJson(store, deletedBlob, {}, null);
          await store.delete(key);
          return empty(response);
        }
        if (method === 'PUT') {
          const isBlob = section === 'blobs';
          const previous = request.headers['if-match'];
          const createOnly = request.headers['if-none-match'] === '*';
          if (!isBlob && (typeof previous === 'string') === createOnly) {
            reject(428, '缺少有效的写入条件');
          }
          const bytes = await body(request, isBlob ? blobLimit : docLimit);
          const current = await getJson(store, marker);
          if (
            !current?.value.active ||
            (section === 'docs' && (await store.get(deleted))) ||
            (isBlob && (await store.get(deletedBlob)))
          ) {
            reject(410, '资料已删除');
          }
          const type =
            request.headers['content-type'] || 'application/octet-stream';
          const etag = await store.put(key, bytes, {
            etag: isBlob || createOnly ? null : previous,
            type,
          });
          if (!etag && !isBlob) reject(412, '文档已更新，请重新合并');
          if (
            !(await getJson(store, marker))?.value.active ||
            (!isBlob && (await store.get(deleted))) ||
            (isBlob && (await store.get(deletedBlob)))
          ) {
            await store.delete(key);
            reject(410, '资料已删除');
          }
          return empty(response, 204, etag ? { ETag: etag } : {});
        }
        reject(404, '接口不存在');
      }

      if (group === 'admin' && target === 'accounts') {
        if (account.role !== 'admin') reject(403, '需要管理员权限');
        if (!section && !item && method === 'GET') {
          const accounts = await list(store, 'accounts/');
          const values = await Promise.all(
            accounts.map(({ key }) => getJson(store, key))
          );
          return json(
            response,
            values
              .filter(entry => entry?.value.id)
              .map(entry => publicAccount(entry.value))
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
          ) {
            reject(400, '账号、显示名或密码格式无效');
          }
          const created = await newAccount(
            login,
            input.name,
            input.password,
            'user'
          );
          if (!(await putJson(store, accountKey(login), created, null)))
            reject(409, '账号已存在');
          return json(response, publicAccount(created), 201);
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
            user.version = randomUUID();
          if (!(await putJson(store, key, user, record.etag)))
            reject(409, '账号已更新，请重试');
          return json(response, publicAccount(user));
        }
        if (item === 'data' && method === 'GET') {
          const prefix = dataPrefix(user);
          const objects = [
            ...(await list(store, prefix)).map(entry => ({
              ...entry,
              path: entry.key.slice(prefix.length),
            })),
            ...(await list(store, registryPrefix(user))).map(entry => ({
              ...entry,
              path: `${entry.key.slice(registryPrefix(user).length)}/workspace.json`,
            })),
          ].filter(
            entry =>
              !entry.path.includes('/deleted-blobs/') &&
              !entry.path.includes('/deleted-docs/')
          );
          const downloadPath = new URL(
            request.url,
            'http://localhost'
          ).searchParams.get('object');
          if (downloadPath !== null) {
            const object = objects.find(object => object.path === downloadPath);
            if (!object) reject(404, '文件不存在');
            const parts = downloadPath.split('/');
            const filename =
              parts.length === 3
                ? decodeId(parts[2])
                : downloadPath.replaceAll('/', '-');
            return download(
              response,
              await store.get(object.key),
              filename,
              true
            );
          }
          return json(response, {
            bytes: objects.reduce((total, object) => total + object.size, 0),
            objects: objects.map(object => ({
              key: object.path,
              size: object.size,
              name:
                object.path.split('/').length === 3
                  ? decodeId(object.path.split('/')[2])
                  : object.path,
            })),
          });
        }
        if (item === 'data' && method === 'DELETE') {
          if (user.enabled) reject(409, '请先停用账号');
          const replacement = {
            ...user,
            cleanup: [...new Set([...(user.cleanup ?? []), user.id])],
            version: randomUUID(),
            id: randomUUID(),
          };
          if (!(await putJson(store, key, replacement, record.etag)))
            reject(409, '账号已更新，请重试');
          for (const id of replacement.cleanup) {
            await clear(store, registryPrefix({ id }));
            await clear(store, dataPrefix({ id }));
          }
          const latest = await getJson(store, key);
          if (latest?.value.id === replacement.id) {
            delete latest.value.cleanup;
            await putJson(store, key, latest.value, latest.etag);
          }
          return empty(response);
        }
      }
      reject(404, '接口不存在');
    } catch (error) {
      if (!(error instanceof HttpError))
        logger.error(
          'AFFiNE R2 API request failed',
          error.name,
          error.$metadata?.httpStatusCode
        );
      if (!response.headersSent)
        json(
          response,
          {
            error:
              error instanceof HttpError ? error.message : '服务暂时不可用',
          },
          error instanceof HttpError ? error.status : 500
        );
      else response.end();
    }
  };
}
