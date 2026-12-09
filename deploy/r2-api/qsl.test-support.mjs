import assert from 'node:assert/strict';

export async function checkQslContract(request, session) {
  const options = {
    method: 'POST',
    json: { count: 1, difficulty: 10, nickname: '房主' },
  };
  assert.equal((await request('qsl', options)).status, 401);
  assert.equal(
    (
      await request('qsl', {
        ...options,
        session,
        json: { ...options.json, count: 0 },
      })
    ).status,
    400
  );

  const created = await request('qsl', { ...options, session });
  assert.equal(created.status, 200);
  const host = await created.json();
  assert.match(host.room.id, /^[a-f0-9]{24}$/u);
  const path = `qsl/${host.room.id}`;
  const post = (action, json, token) =>
    request(`${path}/${action}`, {
      method: 'POST',
      json,
      ...(token && { headers: { 'X-Qsl-Token': token } }),
    });
  assert.equal((await post('start', {})).status, 403);

  const join = nickname =>
    post('join', { nickname }).then(async response => {
      assert.equal(response.status, 200);
      return response.json();
    });
  const [alice, bob] = await Promise.all([join('小明'), join('小红')]);
  assert.equal(alice.room.seed, host.room.seed);
  assert.equal(bob.room.seed, host.room.seed);
  assert.equal((await post('start', {}, alice.token)).status, 403);

  const status = await request(path);
  assert.equal(status.headers.get('Cache-Control'), 'no-store');
  const waiting = await status.json();
  assert.equal(waiting.status, 'waiting');
  assert.equal(waiting.players.length, 3);
  assert.ok(waiting.players.every(p => !('token' in p)));
  assert.equal(
    (await post('progress', { completed: 1, score: 10 }, host.token)).status,
    400
  );
  assert.equal(
    (await (await post('start', {}, host.token)).json()).status,
    'started'
  );
  assert.equal((await post('join', { nickname: '来晚了' })).status, 409);

  const submit = (score, token) =>
    post('progress', { completed: 1, score }, token);
  assert.equal((await submit(500, 'not-a-player')).status, 403);
  assert.equal((await submit(501, alice.token)).status, 400);
  const scores = await Promise.all([
    submit(30, host.token),
    submit(20, alice.token),
    submit(10, bob.token),
  ]);
  assert.ok(scores.every(response => response.status === 200));
  assert.equal((await submit(20, alice.token)).status, 200);

  const finished = await (await request(path)).json();
  assert.equal(finished.status, 'finished');
  assert.deepEqual(
    finished.players.map(p => p.score),
    [30, 20, 10]
  );
}
