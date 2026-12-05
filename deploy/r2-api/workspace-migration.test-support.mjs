import assert from 'node:assert/strict';

export async function checkMigrationContract({ request, first, second }) {
  const root = 'workspaces/new-workspace';
  const stage = root + '/migration';
  const make = (session, method, path, fields = {}) =>
    request(path, { session, method, ...fields });
  const list = async session =>
    (await make(session, 'GET', 'workspaces')).json();

  assert.equal(
    (
      await make(first, 'POST', stage, {
        json: { documents: 0, attachments: 0 },
      })
    ).status,
    400
  );
  assert.equal(
    (
      await make(first, 'POST', stage, {
        json: { documents: 2, attachments: 1 },
      })
    ).status,
    200
  );
  assert.deepEqual(await list(first), []);
  assert.deepEqual(await list(second), []);
  assert.equal((await make(second, 'GET', stage)).status, 404);
  assert.equal(
    (await make(second, 'PUT', root + '/migration-docs/steal', { bytes: 'x' }))
      .status,
    404
  );
  assert.equal((await make(first, 'GET', root + '/docs')).status, 404);
  assert.equal((await make(first, 'PATCH', stage)).status, 409);
  for (const [path, bytes] of [
    ['docs/new-workspace', 'root metadata'],
    ['docs/unchanged-page-id', 'unchanged doc'],
    ['blobs/asset%3D', 'fixture asset'],
  ]) {
    assert.equal(
      (
        await make(first, 'PUT', root + '/migration-' + path, {
          bytes,
          headers: { 'Content-Type': 'image/png' },
        })
      ).status,
      200
    );
  }
  assert.equal(
    (
      await make(first, 'PUT', root + '/migration-docs/unchanged-page-id', {
        bytes: 'should not overwrite',
      })
    ).status,
    409
  );
  assert.equal(
    (await make(first, 'GET', root + '/docs/unchanged-page-id')).status,
    404
  );
  assert.equal((await make(first, 'PATCH', stage)).status, 200);
  assert.equal((await make(first, 'PATCH', stage)).status, 200);
  assert.deepEqual(await list(first), ['new-workspace']);
  assert.deepEqual(await list(second), []);
  assert.equal(
    await (await make(first, 'GET', root + '/docs/unchanged-page-id')).text(),
    'unchanged doc'
  );
  const image = await make(first, 'GET', root + '/blobs/asset%3D');
  assert.equal(await image.text(), 'fixture asset');
  assert.equal(image.headers.get('X-Affine-Blob-Type'), 'image/png');
  assert.equal((await make(first, 'DELETE', stage)).status, 409);

  const abort = 'workspaces/aborted';
  assert.equal(
    (
      await make(first, 'POST', abort + '/migration', {
        json: { documents: 1, attachments: 0 },
      })
    ).status,
    200
  );
  assert.equal(
    (
      await make(first, 'PUT', abort + '/migration-docs/aborted', {
        bytes: 'partial',
      })
    ).status,
    200
  );
  assert.equal((await make(first, 'DELETE', abort + '/migration')).status, 200);
  assert.equal(
    (
      await make(first, 'PUT', abort + '/migration-docs/aborted', {
        bytes: 'late',
      })
    ).status,
    404
  );
  assert.equal((await make(first, 'PATCH', abort + '/migration')).status, 404);
  assert.deepEqual(await list(first), ['new-workspace']);
  assert.equal((await make(first, 'GET', abort + '/migration')).status, 200);
}
