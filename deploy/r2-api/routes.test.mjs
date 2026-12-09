import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';

import { accountKey, newAccount, putJson } from './auth.mjs';
import { createMemoryStore } from './memory-store.test-support.mjs';
import { checkQslContract } from './qsl.test-support.mjs';
import { checkPreferencesContract } from './preferences.test-support.mjs';
import { createHandler } from './routes.mjs';
import { checkSelfAccountContract } from './self-account.test-support.mjs';
import { checkSharingContract } from './shares.test-support.mjs';
import { checkMigrationContract } from './workspace-migration.test-support.mjs';
import { checkLiveShareContract } from './live-share.test-support.mjs';

const origin = 'https://notes.example.test';
const password = 'affine-test-password';

async function fixture(context) {
  const store = createMemoryStore();
  const admin = await newAccount('admin', 'Administrator', password, 'admin');
  await putJson(store, accountKey(admin.login), admin, null);
  const handler = createHandler({
    store,
    origin,
    secret: 's'.repeat(32),
    secure: true,
  });
  const server = createServer(handler).listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => server.close());

  function request(
    path,
    { session, method = 'GET', bytes, json, headers } = {}
  ) {
    return fetch(`http://127.0.0.1:${server.address().port}/v1/${path}`, {
      method,
      headers: {
        Origin: origin,
        ...(session && {
          Cookie: session.cookie,
          'X-Affine-Account': session.id,
        }),
        ...(json && { 'Content-Type': 'application/json' }),
        ...headers,
      },
      body: json ? JSON.stringify(json) : bytes,
    });
  }

  async function login(login, currentPassword = password) {
    const response = await request('login', {
      method: 'POST',
      json: { login, password: currentPassword },
    });
    assert.equal(response.status, 200);
    const cookie = response.headers.get('Set-Cookie');
    assert.match(cookie, /HttpOnly; SameSite=Strict; Secure/);
    const account = await response.json();
    assert.equal(account.password, undefined);
    return { ...account, cookie: cookie.split(';')[0] };
  }

  async function createUser(session, login) {
    const response = await request('admin/accounts', {
      session,
      method: 'POST',
      json: { login, name: login, password },
    });
    assert.equal(response.status, 201);
    return response.json();
  }

  return { request, login, createUser };
}

test('Node API synchronizes account preferences across sessions', async context => {
  const { request, login, createUser } = await fixture(context);
  const admin = await login('admin');
  await createUser(admin, 'alice');
  const alice = await login('alice');
  await checkPreferencesContract(request, () => login('admin'), alice);
});

test('accounts stay separate and only administrators can inspect storage', async context => {
  const { request, login, createUser } = await fixture(context);
  const admin = await login('admin');
  await createUser(admin, 'alice');
  await createUser(admin, 'bob');
  const alice = await login('alice');
  const bob = await login('bob');
  assert.equal((await request('workspaces')).status, 401);
  assert.equal(
    (await request('admin/accounts', { session: alice })).status,
    403
  );
  assert.equal(
    (await request('register', { method: 'POST', json: {} })).status,
    401
  );
  assert.equal(
    (
      await request('workspaces', {
        session: alice,
        headers: { 'X-Affine-Account': bob.id },
      })
    ).status,
    403
  );

  const path = 'workspaces/shared-id';
  const attachment = `${path}/blobs/example%3D`;
  assert.equal(
    (await request(path, { session: alice, method: 'PUT' })).status,
    204
  );
  assert.equal(
    (
      await request(attachment, {
        session: alice,
        method: 'PUT',
        bytes: 'alice-data',
        headers: { 'Content-Type': 'image/png' },
      })
    ).status,
    204
  );
  assert.equal((await request(attachment, { session: bob })).status, 404);
  assert.deepEqual(
    await (await request('workspaces', { session: bob })).json(),
    []
  );
  assert.equal(
    (await request(path, { session: bob, method: 'PUT' })).status,
    204
  );
  assert.equal((await request(attachment, { session: bob })).status, 404);
  const aliceData = await (
    await request('admin/accounts/alice/data', { session: admin })
  ).json();
  assert.equal(
    aliceData.bytes,
    aliceData.objects.reduce((sum, value) => sum + value.size, 0)
  );
  const { key, size } = aliceData.objects.find(
    object => object.name === 'example='
  );
  assert.equal(size, 10);
  const download = await request(
    `admin/accounts/alice/data?${new URLSearchParams({ object: key })}`,
    { session: admin }
  );
  assert.equal(download.headers.get('X-Affine-Blob-Type'), 'image/png');
  assert.equal(await download.text(), 'alice-data');
});

test('document writes require a matching version, and deletes prevent recreation', async context => {
  const { request, login } = await fixture(context);
  const session = await login('admin');
  const workspace = 'workspaces/workspace';
  const path = `${workspace}/docs/doc`;
  await request(workspace, { session, method: 'PUT' });
  const write = (bytes, headers) =>
    request(path, { session, method: 'PUT', bytes, headers });
  assert.equal((await write('first')).status, 428);
  const first = await write('first', { 'If-None-Match': '*' });
  assert.equal(first.status, 204);
  const etag = first.headers.get('ETag');
  assert.equal((await write('second', { 'If-Match': etag })).status, 204);
  assert.equal((await write('stale', { 'If-Match': etag })).status, 412);
  assert.equal(await (await request(path, { session })).text(), 'second');
  assert.equal(
    (await request(path, { session, method: 'DELETE' })).status,
    204
  );
  assert.equal((await write('stale', { 'If-None-Match': '*' })).status, 410);
  assert.equal(
    (await request(workspace, { session, method: 'DELETE' })).status,
    204
  );
  assert.equal(
    (await request(workspace, { session, method: 'PUT' })).status,
    410
  );
});

test('attachment deletes leave a tombstone and prevent later uploads', async context => {
  const { request, login } = await fixture(context);
  const session = await login('admin');
  const workspace = 'workspaces/blob-workspace';
  const blob = `${workspace}/blobs/image-key`;
  assert.equal(
    (await request(workspace, { session, method: 'PUT' })).status,
    204
  );
  assert.equal(
    (
      await request(blob, {
        session,
        method: 'PUT',
        bytes: 'image-bytes',
      })
    ).status,
    204
  );
  assert.equal((await request(blob, { session, method: 'DELETE' })).status, 204);
  assert.equal((await request(blob, { session })).status, 410);
  assert.equal(
    (await request(blob, { session, method: 'PUT', bytes: 'recreated' })).status,
    410
  );
  assert.deepEqual(
    (await (await request(`${workspace}/deleted-blobs`, { session })).json()).map(
      item => item.key
    ),
    ['image-key']
  );
});

test('password changes and disabling revoke sessions, and purge rotates the data namespace', async context => {
  const { request, login, createUser } = await fixture(context);
  const admin = await login('admin');
  const account = await createUser(admin, 'alice');
  const old = await login('alice');
  const nextPassword = 'changed-test-password';
  const path = 'admin/accounts/alice';
  const updated = await request(path, {
    session: admin,
    method: 'PATCH',
    json: { password: nextPassword },
  });
  assert.equal(updated.status, 200);
  assert.equal((await request('session', { session: old })).status, 401);
  const current = await login('alice', nextPassword);
  assert.equal(
    (await request('workspaces/example', { session: current, method: 'PUT' }))
      .status,
    204
  );
  assert.equal(
    (await request(`${path}/data`, { session: admin, method: 'DELETE' }))
      .status,
    409
  );
  assert.equal(
    (
      await request(path, {
        session: admin,
        method: 'PATCH',
        json: { enabled: false },
      })
    ).status,
    200
  );
  assert.equal((await request('session', { session: current })).status, 401);
  assert.equal(
    (await request(`${path}/data`, { session: admin, method: 'DELETE' }))
      .status,
    204
  );
  assert.deepEqual(
    await (await request(`${path}/data`, { session: admin })).json(),
    { bytes: 0, objects: [] }
  );
  assert.equal(
    (
      await request(path, {
        session: admin,
        method: 'PATCH',
        json: { enabled: true },
      })
    ).status,
    200
  );
  const recreated = await login('alice', nextPassword);
  assert.notEqual(recreated.id, account.id);
  assert.deepEqual(
    await (await request('workspaces', { session: recreated })).json(),
    []
  );
});


test('Node API serves protected and public private-R2 shares only through the share route', async context => {
  const { request, login, createUser } = await fixture(context);
  const admin = await login('admin');
  await createUser(admin, 'alice');
  await createUser(admin, 'bob');
  const alice = await login('alice');
  const bob = await login('bob');
  const workspace = 'workspaces/private-notes';
  for (const session of [alice, bob]) {
    assert.equal((await request(workspace, { session, method: 'PUT' })).status, 204);
  }
  const requestAsOwner = (path, options) => request(path, { session: alice, ...options });
  await checkSharingContract(requestAsOwner, request, workspace);
  const path = workspace + '/shares/doc-private';
  assert.deepEqual(await (await request(path, { session: bob })).json(), null);
});

test('Node API supports self-service login/password changes and account-scoped storage', async context => {
  const { request, login } = await fixture(context);
  const admin = await login('admin');
  const visit = (path, options = {}) => request(path, { ...options, bytes: options.body });
  const asAdmin = (path, options) => visit(path, { session: admin, ...options });
  await checkSelfAccountContract(visit, asAdmin);
});

test('automatic share refresh checks source version and never recreates a revoked share', async context => {
  const { request, login } = await fixture(context);
  const session = await login('admin');
  const base = 'workspaces/auto-update';
  const doc = base + '/docs/test-doc';
  const share = base + '/shares/test-doc';
  await request(base, { session, method: 'PUT' });
  const uploaded = await request(doc, {
    session,
    method: 'PUT',
    bytes: 'version one',
    headers: { 'If-None-Match': '*' },
  });
  assert.equal(uploaded.status, 204);
  const etag = uploaded.headers.get('ETag');
  const created = await request(share, {
    session,
    method: 'PUT',
    json: { title: 'one', html: '<p>one</p>', password: 'password-123' },
  });
  const { id } = await created.json();
  const listed = await (await request(base + '/shares', { session })).json();
  assert.deepEqual(listed, [{ docId: 'test-doc', id, sourceEtag: null, snapshotVersion: 0 }]);
  assert.equal((await request(base + '/shares')).status, 401);
  const payload = {
    shareId: id,
    sourceEtag: etag,
    autoSnapshot: { title: 'two', html: '<p>two</p>' },
  };
  assert.equal(
    (
      await request(share, {
        session,
        method: 'PATCH',
        json: { ...payload, sourceEtag: 'stale' },
      })
    ).status,
    409
  );
  assert.equal(
    (
      await request(share, {
        session,
        method: 'PATCH',
        json: { ...payload, autoSnapshot: null },
      })
    ).status,
    400
  );
  assert.equal(
    (await request(share, { method: 'PATCH', json: payload })).status,
    401
  );
  assert.equal(
    (await request(share, { session, method: 'PATCH', json: payload })).status,
    200
  );
  const childDoc = base + '/docs/child-doc';
  const createdChild = await request(childDoc, { session, method: 'PUT', bytes: 'child source', headers: { 'If-None-Match': '*' } });
  assert.equal(createdChild.status, 204);
  const childEtag = createdChild.headers.get('etag');
  const presentationKey = 'a'.repeat(64);
  const child = { id: 'child-doc', etag: childEtag, title: 'child', html: '<p>child</p>', font: { family: 'Serif', size: 18 } };
  const bundle = { ...payload.autoSnapshot, presentationKey, children: [child] };
  assert.equal((await request(share, { session, method: 'PATCH', json: { ...payload, autoSnapshot: { ...bundle, children: [{ ...child, etag: 'stale' }] } } })).status, 409);
  assert.equal((await request(share, { session, method: 'PATCH', json: { ...payload, autoSnapshot: bundle } })).status, 200);
  const relatedPath = 'shared/' + id + '/documents/~child-doc';
  const childView = await request(relatedPath, { method: 'POST', json: { password: 'password-123' } });
  assert.deepEqual(await childView.json(), { passwordRequired: false, title: child.title, html: child.html, font: child.font, relatedIds: ['child-doc'] });
  assert.deepEqual(await (await request(base + '/shares', { session })).json(), [{ docId: 'test-doc', id, sourceEtag: etag, snapshotVersion: 6, presentationKey, dependencies: [{ id: 'child-doc', etag: childEtag }] }]);
  // A stale browser tab cannot overwrite the new bundle with a legacy snapshot.
  assert.equal((await request(share, { session, method: 'PATCH', json: payload })).status, 409);
  const newer = await request(doc, {
    session,
    method: 'PUT',
    bytes: 'newer',
    headers: { 'If-Match': etag },
  });
  assert.equal(newer.status, 204);
  assert.equal(
    (await request(share, { session, method: 'PATCH', json: payload })).status,
    409
  );
  const listedAfter = await (
    await request(base + '/shares', { session })
  ).json();
  assert.deepEqual(listedAfter, [{ docId: 'test-doc', id, sourceEtag: etag, snapshotVersion: 6, presentationKey, dependencies: [{ id: 'child-doc', etag: childEtag }] }]);
  const publicPath = 'shared/' + id;
  assert.deepEqual(
    await (
      await request(publicPath, {
        method: 'POST',
        json: { password: 'password-123' },
      })
    ).json(),
    { passwordRequired: false, ...payload.autoSnapshot, relatedIds: ['child-doc'] }
  );
  assert.equal(
    (await request(share, { session, method: 'DELETE' })).status,
    200
  );
  assert.equal(
    (await request(share, { session, method: 'PATCH', json: payload })).status,
    404
  );
  assert.equal((await request(publicPath)).status, 404);
  const republished = await (
    await request(share, {
      session,
      method: 'PUT',
      json: { title: 'new', html: '<p>new</p>' },
    })
  ).json();
  assert.notEqual(republished.id, id);
  assert.equal(
    (await request(share, { session, method: 'PATCH', json: payload })).status,
    404
  );
  assert.deepEqual(
    await (await request(base + '/shares', { session })).json(),
    [{ docId: 'test-doc', id: republished.id, sourceEtag: null, snapshotVersion: 0 }]
  );
});


test('shared media requires the share password and rejects unlisted or revoked files', async context => {
  const { request, login } = await fixture(context);
  const session = await login('admin');
  const manage = (path, options = {}) => request(path, { session, ...options });
  const visit = request;
  const base = 'workspaces/media-test';
  const blob = base + '/blobs/vid1';
  const share = base + '/shares/doc1';
  assert.equal((await manage(base, { method: 'PUT' })).status, 204);
  assert.equal((await manage(blob, { method: 'PUT', bytes: 'test-video', headers: { 'Content-Type': 'video/mp4' } })).status, 204);
  const img = base + '/blobs/img1';
  const originalImage = new Uint8Array(6 * 1024 * 1024);
  originalImage[0] = 137;
  assert.equal((await manage(img, { method: 'PUT', bytes: originalImage, headers: { 'Content-Type': 'image/png' } })).status, 204);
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

test('Node migration remains private and unpublished until all files arrive', async context => {
  const { request, login, createUser } = await fixture(context);
  const first = await login('admin');
  await createUser(first, 'target');
  const second = await login('target');
  await checkMigrationContract({ request, first, second });
});

test('Node live sharing reads the latest R2 document without a republish', async context => {
  const { request, login } = await fixture(context);
  const session = await login('admin');
  await checkLiveShareContract({
    owner: (path, options) => request(path, { session, ...options }),
    read: request,
  });
});

test('Node API supports guest QSL rooms and concurrent scores', async context => {
  const { request, login } = await fixture(context);
  await checkQslContract(request, await login('admin'));
});
