import { useId, useState } from 'react';

import { PuzzleGame } from './puzzle-game';
import { RoomLobby, ShareLink } from './puzzle-lobby';
import { type RoomAccess, qslUrl, roomRequest } from './puzzle-room-api';
import {
  type Challenge,
  defaultCount,
  type Difficulty,
  difficultyOptions,
  maxCount,
  newSeed,
} from './puzzle-rounds';
import * as styles from './recitation.css';

export function Puzzle({
  initial,
  base = window.location.origin + environment.subPath.replace(/\/$/u, ''),
  apiBase = environment.privateR2ApiUrl,
}: {
  initial?: Challenge;
  base?: string;
  apiBase?: string;
}) {
  const difficultyGroup = useId();
  const [count, setCount] = useState(String(initial?.count ?? defaultCount));
  const [difficulty, setDifficulty] = useState<Difficulty>(
    initial?.difficulty ?? 25
  );
  const [challenge, setChallenge] = useState<Challenge>();
  const [share, setShare] = useState<Challenge>();
  const [hosting, setHosting] = useState(false);
  const [nickname, setNickname] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [room, setRoom] = useState<RoomAccess>();
  const valid =
    Number.isInteger(Number(count)) &&
    Number(count) >= 1 &&
    Number(count) <= maxCount;
  const canShare = /^https?:\/\//u.test(base);

  function settings(): Challenge {
    const fromLink =
      initial?.count === Number(count) && initial.difficulty === difficulty
        ? initial
        : undefined;
    return {
      count: Number(count),
      difficulty,
      seed: fromLink?.seed ?? share?.seed ?? newSeed(),
    };
  }

  const shareUrl =
    share &&
    qslUrl(
      base,
      `challenge?${new URLSearchParams({
        count: String(share.count),
        difficulty: String(share.difficulty),
        seed: String(share.seed),
      })}`
    );

  if (room && apiBase)
    return (
      <RoomLobby
        base={base}
        apiBase={apiBase}
        access={room}
        host
        onLeave={() => {
          setRoom(undefined);
          setHosting(false);
        }}
      />
    );
  if (challenge) {
    return (
      <section className={styles.puzzlePanel}>
        <PuzzleGame
          challenge={challenge}
          onExit={() => setChallenge(undefined)}
        />
      </section>
    );
  }

  return (
    <form
      className={styles.puzzlePanel}
      onSubmit={event => {
        event.preventDefault();
        if (!valid || busy) return;
        if (!hosting) {
          setChallenge(settings());
          return;
        }
        if (!nickname.trim() || !apiBase) return;
        setBusy(true);
        setError('');
        void roomRequest<RoomAccess>(apiBase, '', {
          count: Number(count),
          difficulty,
          nickname: nickname.trim(),
        })
          .then(setRoom)
          .catch((error: Error) => setError(error.message))
          .finally(() => setBusy(false));
      }}
    >
      <h2>QSL 拼拼乐</h2>
      <p>
        {initial
          ? '已载入好友分享的题目，可以直接开始挑战。'
          : '在倒计时结束前，把打散的经文分句按顺序拼回去。'}
      </p>
      <label className={styles.count}>
        本次挑战节数
        <input
          type="number"
          required
          min={1}
          max={maxCount}
          value={count}
          onChange={event => {
            setCount(event.target.value);
            setShare(undefined);
          }}
        />
      </label>
      <fieldset className={styles.difficulty}>
        <legend>选择挑战难度</legend>
        {difficultyOptions.map(option => (
          <label key={option.seconds}>
            <input
              type="radio"
              name={difficultyGroup}
              checked={difficulty === option.seconds}
              onChange={() => {
                setDifficulty(option.seconds);
                setShare(undefined);
              }}
            />
            {option.label} · {option.seconds} 秒
          </label>
        ))}
      </fieldset>
      {hosting && (
        <label className={styles.count}>
          房主昵称
          <input
            required
            maxLength={20}
            value={nickname}
            onChange={event => setNickname(event.target.value)}
          />
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      <div className={styles.puzzleSetupActions}>
        <button
          type="submit"
          className={styles.primaryButton}
          disabled={!valid || busy || (hosting && !nickname.trim())}
        >
          {busy ? '正在创建…' : hosting ? '创建房间' : '开始挑战'}
        </button>
        {hosting ? (
          <button
            type="button"
            className={styles.button}
            disabled={busy}
            onClick={() => {
              setHosting(false);
              setError('');
            }}
          >
            返回单人挑战
          </button>
        ) : (
          canShare && (
            <>
              <button
                type="button"
                className={styles.button}
                disabled={!valid}
                onClick={() => setShare(settings())}
              >
                分享挑战
              </button>
              {apiBase && (
                <button
                  type="button"
                  className={styles.button}
                  onClick={() => setHosting(true)}
                >
                  在线对决
                </button>
              )}
            </>
          )
        )}
      </div>
      {shareUrl && !hosting && (
        <ShareLink key={shareUrl} url={shareUrl} label="同题挑战链接" />
      )}
    </form>
  );
}
