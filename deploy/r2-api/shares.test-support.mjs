import assert from 'node:assert/strict';

export async function checkSharingContract(manage, visit, workspace) {
  const doc = 'doc-private';
  const path = workspace + '/shares/' + doc;
  const password = '页面分享-test-password';
  const snapshot = { title: '仅分享这一页', html: '<p>测试正文</p>' };

  assert.equal(
    (await visit(path, { method: 'PUT', json: snapshot })).status,
    401
  );
  assert.equal(
    (
      await manage(path, {
        method: 'PUT',
        json: { ...snapshot, password: 'short' },
      })
    ).status,
    400
  );
  assert.equal(
    (
      await manage(path, {
        method: 'PUT',
        json: { title: '', html: 'x'.repeat(8 * 1024 * 1024) },
      })
    ).status,
    413
  );
  const result = await manage(path, {
    method: 'PUT',
    json: { ...snapshot, password },
  });
  assert.equal(result.status, 200);
  const { id, passwordRequired, ...metadata } = await result.json();
  assert.match(id, /^[0-9a-f]{32}$/);
  assert.equal(passwordRequired, true);
  assert.deepEqual(Object.keys(metadata), ['updatedAt']);
  const publicPath = 'shared/' + id;

  const locked = await visit(publicPath);
  assert.equal(locked.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await locked.json(), { passwordRequired: true });
  assert.equal((await visit(workspace + '/docs/' + doc)).status, 401);
  assert.equal((await visit(publicPath + '/other')).status, 401);
  assert.equal(
    (await visit(publicPath, { method: 'PUT', json: snapshot })).status,
    404
  );
  const wrong = await visit(publicPath, {
    method: 'POST',
    json: { password: 'incorrect-password' },
  });
  assert.equal(wrong.status, 401);
  assert.ok(!JSON.stringify(await wrong.json()).includes(snapshot.title));
  assert.deepEqual(
    await (
      await visit(publicPath, { method: 'POST', json: { password } })
    ).json(),
    { passwordRequired: false, ...snapshot }
  );

  const revised = { ...snapshot, html: '<p>更新后的版本</p>' };
  assert.equal(
    (await (await manage(path, { method: 'PUT', json: revised })).json()).id,
    id
  );
  assert.deepEqual(await (await visit(publicPath)).json(), {
    passwordRequired: true,
  });
  const newPassword = 'new-share-password';
  assert.equal(
    (await manage(path, { method: 'PATCH', json: { password: newPassword } }))
      .status,
    200
  );
  assert.equal(
    (await visit(publicPath, { method: 'POST', json: { password } })).status,
    401
  );
  assert.deepEqual(
    await (
      await visit(publicPath, {
        method: 'POST',
        json: { password: newPassword },
      })
    ).json(),
    { passwordRequired: false, ...revised }
  );
  assert.equal(
    (await manage(path, { method: 'PATCH', json: { password: null } })).status,
    200
  );
  assert.deepEqual(await (await visit(publicPath)).json(), {
    passwordRequired: false,
    ...revised,
  });
  assert.equal((await manage(path, { method: 'DELETE' })).status, 200);
  assert.equal((await visit(publicPath)).status, 404);

  const republished = await (
    await manage(path, { method: 'PUT', json: snapshot })
  ).json();
  assert.notEqual(republished.id, id);
  assert.equal((await visit(publicPath)).status, 404);
  assert.equal(
    (await manage(workspace + '/docs/' + doc, { method: 'DELETE' })).status,
    204
  );
  assert.equal((await visit('shared/' + republished.id)).status, 404);
  assert.equal(
    (await manage(path, { method: 'PUT', json: snapshot })).status,
    410
  );
}
