import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';

import { createPagesHandler } from './pages.mjs';
import { checkQslContract } from './qsl.test-support.mjs';
import { checkPreferencesContract } from './preferences.test-support.mjs';
import { checkSelfAccountContract } from './self-account.test-support.mjs';
import { checkSharingContract } from './shares.test-support.mjs';
import { checkMigrationContract } from './workspace-migration.test-support.mjs';
import { checkLiveShareContract } from './live-share.test-support.mjs';

function createBucket() {
  const objects = new Map();
  const etag = bytes => createHash('sha256').update(bytes).digest('hex');
  const httpEtag = object => `"${object.etag}"`;
  return {
    async head(key) {
      const object = objects.get(key);
      return object ? { key, size: object.bytes.length, etag: object.etag, httpEtag: httpEtag(object) } : null;
    },
    async get(key) {
      const object = objects.get(key);
      if (!object) return null;
      return {
        key,
        size: object.bytes.length,
        etag: object.etag,
        httpEtag: httpEtag(object),
        httpMetadata: { contentType: object.type },
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(object.bytes);
            controller.close();
          },
        }),
        async text() {
          return new TextDecoder().decode(object.bytes);
        },
      };
    },
    async put(key, value, options = {}) {
      const existing = objects.get(key);
      if (options.onlyIf?.etagMatches?.includes('"')) {
        throw new TypeError('Conditional ETag should not be wrapped in quotes');
      }
      if (
        (options.onlyIf?.etagDoesNotMatch === '*' && existing) ||
        (options.onlyIf?.etagMatches && options.onlyIf.etagMatches !== existing?.etag)
      )
        return null;
      const bytes =
        typeof value === 'string'
          ? new TextEncoder().encode(value)
          : new Uint8Array(value);
      const object = { bytes, etag: etag(bytes), type: options.httpMetadata?.contentType };
      objects.set(key, object);
      return {
        key,
        size: bytes.length,
        etag: object.etag,
        httpEtag: httpEtag(object),
      };
    },
    async delete(key) {
      for (const item of Array.isArray(key) ? key : [key]) objects.delete(item);
    },
    async list({ prefix, cursor, limit }) {
      const entries = [...objects.entries()]
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, object]) => ({
          key,
          size: object.bytes.length,
          etag: object.etag,
          httpEtag: httpEtag(object),
        }));
      const offset = cursor ? Number(cursor) : 0;
      const page = entries.slice(offset, offset + limit);
      const truncated = offset + limit < entries.length;
      return { objects: page, truncated, cursor: truncated ? String(offset + limit) : undefined };
    },
  };
}

async function fixture() {
  const env = {
    AFFINE_BUCKET: createBucket(),
    AFFINE_SESSION_SECRET: 's'.repeat(40),
    AFFINE_ADMIN_LOGIN: 'admin',
    AFFINE_ADMIN_PASSWORD: 'test-admin-password',
    AFFINE_ADMIN_NAME: 'Administrator',
  };
  const origin = 'https://notes.example.test';
  const call = async (path, { cookie, account, method = 'GET', json, body, headers = {} } = {}) => {
    const requestHeaders = new Headers({ Origin: origin, ...headers });
    if (cookie) requestHeaders.set('Cookie', cookie);
    if (account) requestHeaders.set('X-Affine-Account', account);
    if (json !== undefined) requestHeaders.set('Content-Type', 'application/json');
    const request = new Request(`${origin}${path}`, {
      method,
      headers: requestHeaders,
      ...(json !== undefined ? { body: JSON.stringify(json) } : body !== undefined ? { body } : {}),
    });
    return createPagesHandler({ request, env });
  };
  const adminLogin = await call('/v1/login', {
    method: 'POST',
    json: { login: 'admin', password: env.AFFINE_ADMIN_PASSWORD },
  });
  assert.equal(adminLogin.status, 200);
  const admin = await adminLogin.json();
  const cookie = adminLogin.headers.get('Set-Cookie').split(';')[0];
  return { call, admin, cookie };
}

test('Pages API synchronizes account preferences across sessions', async () => {
  const { call, admin, cookie } = await fixture();
  const create = await call('/v1/admin/accounts', {
    cookie,
    account: admin.id,
    method: 'POST',
    json: { login: 'alice', name: 'Alice', password: 'alice-test-password' },
  });
  assert.equal(create.status, 201);
  const login = async (login, password) => {
    const response = await call('/v1/login', { method: 'POST', json: { login, password } });
    assert.equal(response.status, 200);
    return { ...(await response.json()), cookie: response.headers.get('Set-Cookie').split(';')[0] };
  };
  const alice = await login('alice', 'alice-test-password');
  await checkPreferencesContract(
    (path, { session, ...options } = {}) => call(`/v1/${path}`, {
      ...options,
      cookie: session?.cookie,
      account: options.headers?.['X-Affine-Account'] ?? session?.id,
    }),
    () => login('admin', 'test-admin-password'),
    alice
  );
});

test('Pages API bootstraps the admin and enforces account and document isolation', async () => {
  const { call, admin, cookie } = await fixture();
  const create = await call('/v1/admin/accounts', {
    cookie,
    account: admin.id,
    method: 'POST',
    json: { login: 'alice', name: 'Alice', password: 'alice-test-password' },
  });
  assert.equal(create.status, 201);
  const aliceLogin = await call('/v1/login', {
    method: 'POST',
    json: { login: 'alice', password: 'alice-test-password' },
  });
  assert.equal(aliceLogin.status, 200);
  const alice = await aliceLogin.json();
  const aliceCookie = aliceLogin.headers.get('Set-Cookie').split(';')[0];
  const workspace = '/v1/workspaces/workspace-1';
  assert.equal((await call(workspace, { cookie: aliceCookie, account: alice.id, method: 'PUT' })).status, 204);
  const doc = `${workspace}/docs/page-1`;
  const first = await call(doc, {
    cookie: aliceCookie,
    account: alice.id,
    method: 'PUT',
    headers: { 'If-None-Match': '*' },
    body: 'first version',
  });
  assert.equal(first.status, 204);
  const etag = first.headers.get('ETag');
  assert.match(etag, /^".+"$/);
  const listing = await call(`${workspace}/docs`, { cookie: aliceCookie, account: alice.id });
  assert.deepEqual(await listing.json(), [{ key: 'page-1', etag }]);
  const update = await call(doc, {
    cookie: aliceCookie,
    account: alice.id,
    method: 'PUT',
    headers: { 'If-Match': etag },
    body: 'second version',
  });
  assert.equal(update.status, 204);
  assert.notEqual(update.headers.get('ETag'), etag);
  const stale = await call(doc, {
    cookie: aliceCookie,
    account: alice.id,
    method: 'PUT',
    headers: { 'If-Match': etag },
    body: 'stale version',
  });
  assert.equal(stale.status, 412);
  const current = await call(doc, { cookie: aliceCookie, account: alice.id });
  assert.equal(current.headers.get('ETag'), update.headers.get('ETag'));
  assert.equal(await current.text(), 'second version');
  const unauthorized = await call(doc, { cookie: aliceCookie, account: admin.id });
  assert.equal(unauthorized.status, 403);
});

test('Pages API rejects other origins and supports same-origin preflight', async () => {
  const { call } = await fixture();
  const denied = await call('/v1/session', { headers: { Origin: 'https://attacker.example' } });
  assert.equal(denied.status, 403);
  const preflight = await call('/v1/login', { method: 'OPTIONS' });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Credentials'), 'true');
});

test('Pages API upgrades an existing administrator without changing its data namespace', async () => {
  const bucket = createBucket();
  const oldAdmin = {
    id: 'existing-admin-id',
    login: 'admin',
    name: 'Administrator',
    role: 'admin',
    enabled: true,
    createdAt: new Date().toISOString(),
    version: 'old-session-version',
    password: { salt: 'legacy-salt', hash: 'legacy-scrypt-hash' },
  };
  await bucket.put('accounts/admin.json', JSON.stringify(oldAdmin), {
    httpMetadata: { contentType: 'application/json' },
    onlyIf: { etagDoesNotMatch: '*' },
  });
  const env = {
    AFFINE_BUCKET: bucket,
    AFFINE_SESSION_SECRET: 's'.repeat(40),
    AFFINE_ADMIN_LOGIN: 'admin',
    AFFINE_ADMIN_PASSWORD: 'new-admin-password',
  };
  const response = await createPagesHandler({
    request: new Request('https://notes.example.test/v1/login', {
      method: 'POST',
      headers: { Origin: 'https://notes.example.test', 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'admin', password: 'new-admin-password' }),
    }),
    env,
  });
  assert.equal(response.status, 200);
  const admin = await response.json();
  assert.equal(admin.id, oldAdmin.id);
  assert.equal(admin.login, oldAdmin.login);
  const stored = JSON.parse(await (await bucket.get('accounts/admin.json')).text());
  assert.equal(stored.password.algorithm, 'pbkdf2-sha256');
  assert.notEqual(stored.version, oldAdmin.version);
});

test('Pages API deletes attachments permanently and prevents their recreation', async () => {
  const { call, admin, cookie } = await fixture();
  const accountHeader = admin.id;
  const workspace = '/v1/workspaces/workspace-blob-delete';
  assert.equal(
    (await call(workspace, { cookie, account: accountHeader, method: 'PUT' }))
      .status,
    204
  );
  const blob = `${workspace}/blobs/image-key`;
  assert.equal(
    (
      await call(blob, {
        cookie,
        account: accountHeader,
        method: 'PUT',
        body: 'image-bytes',
      })
    ).status,
    204
  );
  assert.equal(
    (await call(blob, { cookie, account: accountHeader, method: 'DELETE' }))
      .status,
    204
  );
  assert.equal(
    (await call(blob, { cookie, account: accountHeader })).status,
    410
  );
  assert.equal(
    (
      await call(blob, {
        cookie,
        account: accountHeader,
        method: 'PUT',
        body: 'recreated-image',
      })
    ).status,
    410
  );
  const deleted = await call(`${workspace}/deleted-blobs`, {
    cookie,
    account: accountHeader,
  });
  assert.deepEqual(
    (await deleted.json()).map(item => item.key),
    ['image-key']
  );
});


test('Pages API serves protected and public private-R2 shares only through the share route', async () => {
  const { call, admin, cookie } = await fixture();
  const workspace = 'workspaces/private-notes';
  const visit = (path, options) => call('/v1/' + path, options);
  const manage = (path, options) => visit(path, { cookie, account: admin.id, ...options });
  assert.equal((await manage(workspace, { method: 'PUT' })).status, 204);
  await checkSharingContract(manage, visit, workspace);
});

test('Pages API supports self-service login/password changes and account-scoped storage', async () => {
  const { call, admin, cookie } = await fixture();
  const visit = (path, options) => call('/v1/' + path, options);
  const asAdmin = (path, options) => visit(path, { cookie, account: admin.id, ...options });
  await checkSelfAccountContract(visit, asAdmin);
});

test('Pages API updates only an existing share for the current document ETag', async () => {
  const { call, admin, cookie } = await fixture();
  const manage = (path, options = {}) =>
    call('/v1/' + path, { cookie, account: admin.id, ...options });
  const visit = (path, options = {}) => call('/v1/' + path, options);
  const base = 'workspaces/auto';
  const doc = base + '/docs/doc';
  const share = base + '/shares/doc';
  assert.equal((await manage(base, { method: 'PUT' })).status, 204);
  const uploaded = await manage(doc, {
    method: 'PUT',
    body: 'first',
    headers: { 'If-None-Match': '*' },
  });
  assert.equal(uploaded.status, 204);
  const etag = uploaded.headers.get('ETag');
  const created = await (
    await manage(share, {
      method: 'PUT',
      json: {
        title: 'before',
        html: '<p>before</p>',
        password: 'password-123',
      },
    })
  ).json();
  const payload = {
    shareId: created.id,
    sourceEtag: etag,
    autoSnapshot: { title: 'after', html: '<p>after</p>' },
  };
  assert.equal(
    (await manage(share, { method: 'PATCH', json: payload })).status,
    200
  );
  assert.deepEqual(await (await manage(base + '/shares')).json(), [
    { docId: 'doc', id: created.id, sourceEtag: etag, snapshotVersion: 5 },
  ]);
  assert.deepEqual(
    await (
      await visit('shared/' + created.id, {
        method: 'POST',
        json: { password: 'password-123' },
      })
    ).json(),
    { passwordRequired: false, ...payload.autoSnapshot }
  );
  assert.equal((await manage(share, { method: 'DELETE' })).status, 200);
  assert.equal(
    (await manage(share, { method: 'PATCH', json: payload })).status,
    404
  );
  assert.equal((await visit('shared/' + created.id)).status, 404);
});


test('shared media requires the share password and rejects unlisted or revoked files', async () => {
  const { call, admin, cookie } = await fixture();
  const callApi = (path, options = {}) => call('/v1/' + path, { ...options });
  const manage = (path, options = {}) => callApi(path, { cookie, account: admin.id, ...options });
  const visit = callApi;
  const base = 'workspaces/media-test';
  const blob = base + '/blobs/vid1';
  const share = base + '/shares/doc1';
  assert.equal((await manage(base, { method: 'PUT' })).status, 204);
  assert.equal((await manage(blob, { method: 'PUT', body: 'test-video', headers: { 'Content-Type': 'video/mp4' } })).status, 204);
  const img = base + '/blobs/img1';
  const originalImage = new Uint8Array(6 * 1024 * 1024);
  originalImage[0] = 137;
  assert.equal((await manage(img, { method: 'PUT', body: originalImage, headers: { 'Content-Type': 'image/png' } })).status, 204);
  const z = await manage('me/storage-details?workspace=media-test');
  assert.equal(z.status, 200);
  const breakdown = await z.json();
  assert.equal(breakdown.workspace.attachments.bytes, originalImage.length + 'test-video'.length);
  assert.deepEqual(breakdown.workspace, breakdown.account);
  const published = await manage(share, { method: 'PUT', json: { title: 'video', html: '<p>video</p>', password: 'password-123', children: [{ id: 'child', title: 'linked', html: '<p>linked</p>', media: [{ id: 'vid1', name: 'video.mp4', type: 'video/mp4' }, { id: 'img1', name: 'image.png', type: 'image/png' }] }] } });
  assert.equal(published.status, 200);
  const { id } = await published.json();
  const media = 'shared/' + id + '/media/vid1';
  assert.deepEqual(await (await visit('shared/' + id)).json(), { passwordRequired: true });
  assert.equal((await visit(media)).status, 401);
  assert.equal((await visit(media, { method: 'POST', json: { password: 'wrong-password' } })).status, 401);
  const authorized = await visit(media, { method: 'POST', json: { password: 'password-123' } });
  assert.equal(authorized.status, 200);
  assert.equal(await authorized.text(), 'test-video');
  const image = 'shared/' + id + '/media/img1';
  assert.equal((await visit(image)).status, 401);
  const readImage = await visit(image, { method: 'POST', json: { password: 'password-123' } });
  assert.equal(readImage.status, 200);
  assert.equal(readImage.headers.get('X-Affine-Blob-Type'), 'image/png');
  assert.equal((await readImage.arrayBuffer()).byteLength, originalImage.length);
  const gallery = await (await manage(base + '/shares?include=media')).json();
  assert.deepEqual(gallery[0].mediaIds.sort(), ['img1', 'vid1']);
  assert.equal((await visit('shared/' + id + '/media/other', { method: 'POST', json: { password: 'password-123' } })).status, 404);
  assert.equal((await manage(base + '/docs/child', { method: 'DELETE' })).status, 204);
  assert.equal((await visit('shared/' + id + '/documents/~child', { method: 'POST', json: { password: 'password-123' } })).status, 404);
  assert.equal((await visit(media, { method: 'POST', json: { password: 'password-123' } })).status, 404);
  assert.equal((await visit(image, { method: 'POST', json: { password: 'password-123' } })).status, 404);
  assert.equal((await manage(share, { method: 'DELETE' })).status, 200);
  assert.equal((await visit(media, { method: 'POST', json: { password: 'password-123' } })).status, 404);
});

test('Pages migration remains private and unpublished until all files arrive', async () => {
  const { call, admin, cookie } = await fixture();
  const add = await call('/v1/admin/accounts', {
    cookie, account: admin.id, method: 'POST',
    json: { login: 'target', name: 'Target', password: 'target-test-password' },
  });
  assert.equal(add.status, 201);
  const auth = await call('/v1/login', {
    method: 'POST', json: { login: 'target', password: 'target-test-password' },
  });
  assert.equal(auth.status, 200);
  const target = await auth.json();
  await checkMigrationContract({
    first: { id: admin.id, cookie },
    second: { id: target.id, cookie: auth.headers.get('Set-Cookie').split(';')[0] },
    request: (path, { session, bytes, ...options }) => call('/v1/' + path, {
      ...options, account: session.id, cookie: session.cookie, body: bytes,
    }),
  });
});

test('Pages live sharing reads the latest R2 document without a republish', async () => {
  const { call, admin, cookie } = await fixture();
  await checkLiveShareContract({
    owner: (path, { bytes, ...options } = {}) => call('/v1/' + path, {
      ...options, account: admin.id, cookie, body: bytes,
    }),
    read: (path, options) => call('/v1/' + path, options),
  });
});

test('Pages API supports guest QSL rooms and concurrent scores', async () => {
  const { call, cookie } = await fixture();
  await checkQslContract(
    (path, { session, ...options } = {}) =>
      call(`/v1/${path}`, { ...options, cookie: session?.cookie }),
    { cookie }
  );
});
