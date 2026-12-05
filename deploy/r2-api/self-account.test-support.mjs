import assert from 'node:assert/strict';

export async function checkSelfAccountContract(visit, asAdmin) {
  const login = 'self-user';
  const password = 'initial8';
  const workspace = 'workspaces/w-self';
  const create = await asAdmin('admin/accounts', {
    method: 'POST',
    json: { login, password, name: '测试账号' },
  });
  assert.equal(create.status, 201);
  const user = await create.json();
  const short = await asAdmin('admin/accounts', {
    method: 'POST',
    json: { login: 'short-user', password: 'seven77', name: '测试短密码' },
  });
  assert.equal(short.status, 400);
  const other = await asAdmin('admin/accounts', {
    method: 'POST',
    json: { login: 'other-user', password, name: '另一账号' },
  });
  assert.equal(other.status, 201);

  const signIn = (login, password) =>
    visit('login', { method: 'POST', json: { login, password } });
  const session = async response => {
    assert.equal(response.status, 200);
    const account = await response.json();
    const cookie = response.headers.get('Set-Cookie').split(';')[0];
    assert.ok(!account.storageLogin && !account.password);
    return (path, options) =>
      visit(path, {
        ...options,
        headers: {
          Cookie: cookie,
          'X-Affine-Account': account.id,
          ...options?.headers,
        },
      });
  };

  const own = await session(await signIn(login, password));
  const second = await session(await signIn('other-user', password));
  for (const request of [own, second])
    assert.equal((await request(workspace, { method: 'PUT' })).status, 204);
  assert.equal(
    (
      await own(workspace + '/docs/document', {
        method: 'PUT',
        body: 'note1234',
        headers: { 'If-None-Match': '*' },
      })
    ).status,
    204
  );
  assert.equal(
    (
      await second(workspace + '/blobs/attachment', {
        method: 'PUT',
        body: 'only for second account',
      })
    ).status,
    204
  );

  assert.deepEqual(await (await own('me/storage')).json(), {
    bytes: 8,
    documents: 1,
    attachments: 0,
    shares: 0,
  });
  const totals = await (await asAdmin('admin/storage')).json();
  assert.deepEqual(totals, {
    bytes: 31,
    documents: 1,
    attachments: 1,
    shares: 0,
  });
  assert.equal((await own('admin/storage')).status, 403);
  assert.equal((await visit('me/storage')).status, 401);

  const snapshot = { title: '分享保留', html: '<p>测试</p>' };
  const published = await own(workspace + '/shares/document', {
    method: 'PUT',
    json: snapshot,
  });
  assert.equal(published.status, 200);
  const { id } = await published.json();

  const patch = json => own('me', { method: 'PATCH', json });
  assert.equal(
    (await patch({ name: '不应保存', currentPassword: 'wrong-pass' })).status,
    400
  );
  assert.equal(
    (await patch({ login: 'other-user', currentPassword: password })).status,
    409
  );
  const next = await session(
    await patch({
      login: 'renamed-user',
      name: '自己修改',
      currentPassword: password,
      password: 'updated8',
      role: 'admin',
      enabled: false,
    })
  );
  assert.equal((await own('session')).status, 401);
  assert.equal((await signIn(login, 'updated8')).status, 401);
  assert.equal((await signIn('renamed-user', password)).status, 401);
  const changed = await (await next('session')).json();
  assert.equal(changed.id, user.id);
  assert.equal(changed.name, '自己修改');
  assert.equal(changed.role, 'user');
  assert.equal(changed.enabled, true);
  assert.equal((await signIn('renamed-user', 'updated8')).status, 200);
  assert.deepEqual(await (await next('workspaces')).json(), ['w-self']);
  assert.equal(
    await (await next(workspace + '/docs/document')).text(),
    'note1234'
  );
  assert.deepEqual(await (await visit('shared/' + id)).json(), {
    passwordRequired: false,
    ...snapshot,
  });
  assert.equal((await asAdmin('admin/accounts/renamed-user/data')).status, 200);
  assert.equal((await asAdmin('admin/accounts/self-user/data')).status, 404);
  const accounts = await (await asAdmin('admin/accounts')).json();
  assert.equal(accounts.filter(account => account.id === user.id).length, 1);
  assert.equal(
    accounts.find(account => account.id === user.id).login,
    'renamed-user'
  );
}
