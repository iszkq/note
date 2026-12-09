import type { Challenge } from './puzzle-rounds';

export type Room = Challenge & {
  id: string;
  status: 'waiting' | 'started' | 'finished';
  players: { id: string; nickname: string; completed: number; score: number }[];
};
export type RoomAccess = { room: Room; token: string };

export async function roomRequest<T>(
  base: string,
  path = '',
  data?: object,
  token?: string
): Promise<T> {
  const url = `${base.replace(/\/$/u, '')}/v1/qsl${path}`;
  const response = await fetch(url, {
    method: data ? 'POST' : 'GET',
    cache: 'no-store',
    credentials: data && !path ? 'include' : 'omit',
    signal: AbortSignal.timeout(8000),
    headers: {
      ...(data && { 'Content-Type': 'application/json' }),
      ...(token && { 'X-Qsl-Token': token }),
    },
    body: data && JSON.stringify(data),
  }).catch(() => {
    throw new Error('无法连接拼拼乐房间服务。');
  });
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('这个站点未启用拼拼乐房间服务。');
  }
  const result = await response.json();
  if (!response.ok) {
    throw new Error(
      typeof result.error === 'string' ? result.error : '房间暂不可用。'
    );
  }
  return result as T;
}

export function qslUrl(base: string, path: string) {
  return `${base.replace(/\/$/u, '')}/qsl/${path}`;
}
