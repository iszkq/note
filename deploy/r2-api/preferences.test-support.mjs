import assert from 'node:assert/strict';

export async function checkPreferencesContract(request, signIn, otherAccount) {
  const first = await signIn();
  const second = await signIn();
  const path = 'me/preferences';
  const save = (session, json) =>
    request(path, { session, method: 'PATCH', json });

  assert.equal((await request(path)).status, 401);
  assert.deepEqual(await (await request(path, { session: first })).json(), {});
  const writes = await Promise.all([
    save(first, { changes: { 'editor:fontSize': '21' } }),
    save(second, {
      changes: {
        appearance: 'dark',
        'theme:light:--affine-primary-color': '#324a66',
      },
    }),
  ]);
  assert.deepEqual(
    writes.map(result => result.status),
    [200, 200]
  );
  const reloaded = await signIn();
  const preferences = {
    'editor:fontSize': '21',
    appearance: 'dark',
    'theme:light:--affine-primary-color': '#324a66',
  };
  assert.deepEqual(
    await (await request(path, { session: reloaded })).json(),
    preferences
  );
  const migrated = await save(reloaded, {
    defaults: { 'editor:fontSize': '12', 'editor:fontFamily': '"Serif"' },
  });
  assert.deepEqual(await migrated.json(), {
    ...preferences,
    'editor:fontFamily': '"Serif"',
  });
  assert.deepEqual(
    await (await request(path, { session: otherAccount })).json(),
    {}
  );
  assert.equal(
    (await save(first, { changes: { password: 'unused' } })).status,
    400
  );
  assert.equal(
    (await save(first, { changes: { 'editor:fontSize': 'bad JSON' } })).status,
    400
  );
  assert.equal(
    (
      await request(path, {
        session: first,
        headers: { 'X-Affine-Account': otherAccount.id },
      })
    ).status,
    403
  );
}
