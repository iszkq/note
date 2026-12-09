import { useEffect, useState } from 'react';

import { PuzzleGame } from './puzzle-game';
import {
  type Room,
  type RoomAccess,
  qslUrl,
  roomRequest,
} from './puzzle-room-api';
import * as styles from './recitation.css';

export function ShareLink({ url, label }: { url: string; label: string }) {
  const [message, setMessage] = useState('');
  return (
    <div className={styles.puzzleShare}>
      <label>
        <span>{label}</span>
        <input
          readOnly
          value={url}
          onFocus={event => event.currentTarget.select()}
        />
      </label>
      <button
        type="button"
        className={styles.button}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setMessage('链接已复制');
          } catch {
            setMessage('请手动选中并复制链接。');
          }
        }}
      >
        复制链接
      </button>
      {message && <p role="status">{message}</p>}
    </div>
  );
}

export function RoomLobby({
  base,
  apiBase,
  access,
  host = false,
  onLeave,
}: {
  base: string;
  apiBase: string;
  access: RoomAccess;
  host?: boolean;
  onLeave: () => void;
}) {
  const [room, setRoom] = useState(access.room);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pollError, setPollError] = useState('');
  const path = `/${access.room.id}`;
  const waiting = room.status === 'waiting';

  useEffect(() => {
    if (room.status === 'finished') return;
    let active = true;
    let timer: number;
    const poll = async () => {
      try {
        const update = await roomRequest<Room>(apiBase, path);
        if (!active) return;
        setPollError('');
        setRoom(current =>
          (current.status === 'started' && update.status === 'waiting') ||
          current.status === 'finished'
            ? current
            : update
        );
      } catch (error) {
        if (active) setPollError((error as Error).message);
      }
      if (active) timer = window.setTimeout(() => void poll(), 2000);
    };
    timer = window.setTimeout(() => void poll(), 2000);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [apiBase, path, room.status]);

  async function start() {
    setBusy(true);
    setError('');
    try {
      setRoom(
        await roomRequest<Room>(apiBase, `${path}/start`, {}, access.token)
      );
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.puzzlePanel} aria-label="在线对决">
      <header className={styles.roundHeader}>
        <div>
          <h2>拼拼乐在线对决</h2>
          <p>
            {room.count} 节 · 每题 {room.difficulty} 秒
          </p>
        </div>
        <button className={styles.button} type="button" onClick={onLeave}>
          离开房间
        </button>
      </header>
      {waiting && (
        <>
          {host && (
            <ShareLink url={qslUrl(base, room.id)} label="对决邀请链接" />
          )}
          <p role="status">
            {host
              ? '邀请朋友加入后，由你统一开赛。'
              : '等待房主开始比赛，开赛后会自动进入答题。'}
          </p>
          {host && (
            <div>
              <button
                className={styles.primaryButton}
                type="button"
                disabled={busy}
                onClick={() => void start()}
              >
                {busy ? '正在开赛…' : '房主开始比赛'}
              </button>
            </div>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {pollError && <p role="status">{pollError} 排行榜会自动重试。</p>}
      {!waiting && (
        <PuzzleGame
          challenge={access.room}
          online
          onExit={onLeave}
          onProgress={async (completed, score) => {
            const update = await roomRequest<Room>(
              apiBase,
              `${path}/progress`,
              { completed, score },
              access.token
            );
            setRoom(update);
          }}
        />
      )}
      <aside className={styles.puzzleLeaderboard} aria-label="排行榜">
        <strong>
          排行榜 · {room.players.length} 人参赛
          {room.status === 'finished' && ' · 已结束'}
        </strong>
        <ol>
          {room.players.map(player => (
            <li key={player.id}>
              <span>{player.nickname}</span>
              <span>
                {player.score} 分 · {player.completed}/{room.count} 节
              </span>
            </li>
          ))}
        </ol>
      </aside>
    </section>
  );
}

export function GuestPuzzle({
  base,
  apiBase,
  id,
}: {
  base: string;
  apiBase: string;
  id: string;
}) {
  const [access, setAccess] = useState<RoomAccess>();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [left, setLeft] = useState(false);

  if (left)
    return (
      <section className={styles.puzzlePanel}>
        <h2>已离开房间</h2>
        <a href={qslUrl(base, 'challenge')}>返回拼拼乐</a>
      </section>
    );
  if (access)
    return (
      <RoomLobby
        base={base}
        apiBase={apiBase}
        access={access}
        onLeave={() => setLeft(true)}
      />
    );
  return (
    <form
      className={styles.puzzlePanel}
      onSubmit={event => {
        event.preventDefault();
        if (!name.trim() || busy) return;
        setBusy(true);
        setError('');
        void roomRequest<RoomAccess>(apiBase, `/${id}/join`, {
          nickname: name.trim(),
        })
          .then(setAccess)
          .catch((error: Error) => setError(error.message))
          .finally(() => setBusy(false));
      }}
    >
      <h2>拼拼乐在线对决</h2>
      <p>输入昵称加入房间。所有人将按相同顺序答同一套题。</p>
      <label className={styles.count}>
        你的昵称
        <input
          type="text"
          required
          maxLength={20}
          value={name}
          onChange={event => setName(event.target.value)}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <div>
        <button
          type="submit"
          className={styles.primaryButton}
          disabled={busy || !name.trim()}
        >
          {busy ? '正在加入…' : '加入对决'}
        </button>
      </div>
    </form>
  );
}
