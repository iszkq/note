// Shared by the Pages and Node deployments of the private R2 API.
const expiresIn = 2 * 60 * 60 * 1000;
const roomKey = id => `qsl/rooms/${id}.json`;
const randomHex = size =>
  Array.from(crypto.getRandomValues(new Uint8Array(size)), byte =>
    byte.toString(16).padStart(2, '0')
  ).join('');
const inRange = (value, min, max) =>
  Number.isInteger(value) && value >= min && value <= max;

function player(nickname) {
  return {
    id: crypto.randomUUID(),
    token: randomHex(32),
    nickname,
    completed: 0,
    score: 0,
  };
}

function snapshot(room) {
  const { id, count, difficulty, seed, status } = room;
  const players = room.players
    .map(({ id, nickname, completed, score }) => ({
      id,
      nickname,
      completed,
      score,
    }))
    .sort((a, b) => b.score - a.score || b.completed - a.completed);
  return { id, count, difficulty, seed, status, players };
}

export function createQslHandler({ reject }) {
  function name(input) {
    const nickname =
      typeof input.nickname === 'string' ? input.nickname.trim() : '';
    if (!nickname || nickname.length > 20)
      reject(400, '昵称须为 1–20 个字符。');
    return nickname;
  }

  return async ({
    method,
    id,
    action,
    extra,
    get,
    put,
    readJson,
    getAccount,
    token,
  }) => {
    if (extra) reject(404, '接口不存在。');
    if (method === 'POST' && !id && !action) {
      if (!(await getAccount())) reject(401, '请登录后创建房间。');
      const input = await readJson();
      const { count, difficulty } = input;
      if (!inRange(count, 1, 500) || ![10, 17, 25].includes(difficulty)) {
        reject(400, '房间节数或难度无效。');
      }
      const host = player(name(input));
      const room = {
        id: randomHex(12),
        count,
        difficulty,
        seed: crypto.getRandomValues(new Uint32Array(1))[0],
        status: 'waiting',
        expires: Date.now() + expiresIn,
        players: [host],
      };
      if (!(await put(roomKey(room.id), room, null)))
        reject(503, '创建房间失败，请重试。');
      return { room: snapshot(room), token: host.token };
    }

    if (!/^[a-f0-9]{24}$/u.test(id ?? '')) reject(404, '房间不存在。');
    const key = roomKey(id);
    const load = async () => {
      const record = await get(key);
      if (!record || record.value.expires <= Date.now())
        reject(404, '房间不存在或已过期。');
      return record;
    };

    if (method === 'GET' && !action) return snapshot((await load()).value);
    if (method !== 'POST' || !['join', 'start', 'progress'].includes(action))
      reject(404, '接口不存在。');
    const input = await readJson();

    // Conditional writes allow simultaneous joins/progress without clobbering scores.
    for (let attempt = 0; attempt < 5; attempt++) {
      const { value: room, etag } = await load();
      let guest;
      if (action === 'join') {
        const nickname = name(input);
        if (room.status !== 'waiting') reject(409, '比赛已经开始。');
        if (room.players.length >= 32) reject(409, '房间已满。');
        if (room.players.some(p => p.nickname === nickname))
          reject(409, '此昵称已被使用。');
        guest = player(nickname);
        room.players.push(guest);
      } else if (action === 'start') {
        if (room.players[0].token !== token) reject(403, '只有房主可以开赛。');
        if (room.status !== 'waiting') return snapshot(room);
        room.status = 'started';
      } else {
        const participant = room.players.find(p => p.token === token);
        if (!participant) reject(403, '请先加入房间。');
        const { completed, score } = input;
        if (
          room.status !== 'waiting' &&
          completed === participant.completed &&
          score === participant.score
        ) {
          return snapshot(room);
        }
        // This casual scoreboard uses the score calculated by each participant's browser.
        if (
          room.status !== 'started' ||
          completed !== participant.completed + 1 ||
          completed > room.count ||
          !inRange(score, participant.score, participant.score + 500)
        ) {
          reject(400, '成绩与当前进度不一致。');
        }
        participant.completed = completed;
        participant.score = score;
        if (room.players.every(p => p.completed === room.count))
          room.status = 'finished';
      }
      if (await put(key, room, etag)) {
        return guest
          ? { room: snapshot(room), token: guest.token }
          : snapshot(room);
      }
    }
    reject(503, '房间繁忙，请重试。');
  };
}
