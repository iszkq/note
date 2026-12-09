import { useEffect, useState } from 'react';

import { type Challenge, createRound } from './puzzle-rounds';
import * as styles from './recitation.css';

export function PuzzleGame({
  challenge,
  online = false,
  onExit,
  onProgress,
}: {
  challenge: Challenge;
  online?: boolean;
  onExit: () => void;
  onProgress?: (completed: number, score: number) => Promise<void>;
}) {
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number[]>([]);
  const [deadline, setDeadline] = useState(
    () => Date.now() + challenge.difficulty * 1000
  );
  const [time, setTime] = useState(challenge.difficulty * 1000);
  const [score, setScore] = useState(0);
  const [result, setResult] = useState<{
    points: number;
    correct: boolean;
    expired: boolean;
  }>();
  const [complete, setComplete] = useState(false);
  const [syncError, setSyncError] = useState('');
  const [syncing, setSyncing] = useState(false);
  const round = createRound(challenge.seed, index);
  const last = index + 1 === challenge.count;
  const matched = (i: number) => round.parts[selected[i]] === round.parts[i];

  useEffect(() => {
    if (result || complete) return;
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, deadline - Date.now());
      setTime(remaining);
      if (!remaining) {
        setResult({ correct: false, points: 0, expired: true });
      }
    }, 50);
    return () => window.clearInterval(timer);
  }, [complete, deadline, result]);

  function submit() {
    const remaining = Math.max(0, deadline - Date.now());
    const correct = remaining > 0 && round.parts.every((_, i) => matched(i));
    const points = correct
      ? round.parts.length * 10 + Math.round(remaining / 500)
      : 0;
    setTime(remaining);
    setScore(current => current + points);
    setResult({ correct, points, expired: remaining === 0 });
  }

  async function advance() {
    if (!result || syncing) return;
    if (!result.correct && !online) {
      onExit();
      return;
    }
    if (onProgress) {
      setSyncError('');
      setSyncing(true);
      try {
        await onProgress(index + 1, score);
      } catch (error) {
        setSyncError(
          error instanceof Error ? error.message : '成绩同步失败，请重试。'
        );
        return;
      } finally {
        setSyncing(false);
      }
    }
    if (last) setComplete(true);
    else {
      setIndex(index + 1);
      setSelected([]);
      setResult(undefined);
      setTime(challenge.difficulty * 1000);
      setDeadline(Date.now() + challenge.difficulty * 1000);
    }
  }

  if (complete) {
    return (
      <>
        <h2>挑战完成！</h2>
        <p role="status">
          共 {challenge.count} 节经文，最终得分 {score}。
        </p>
        {!online && (
          <div>
            <button
              className={styles.primaryButton}
              type="button"
              onClick={onExit}
            >
              再次挑战
            </button>
          </div>
        )}
      </>
    );
  }

  return (
    <>
      <header className={styles.roundHeader}>
        <div>
          <p>
            第 {index + 1} / {challenge.count} 节
          </p>
          <h2>启示录 {round.reference}</h2>
        </div>
        <div className={styles.roundStats}>
          <strong role="timer" aria-label="剩余时间">
            {(time / 1000).toFixed(2)} 秒
          </strong>
          <span>{score} 分</span>
        </div>
      </header>
      <progress
        className={styles.puzzleTimer}
        aria-label="本题剩余进度"
        max={challenge.difficulty * 1000}
        value={time}
      />
      <div className={styles.puzzleArea} role="group" aria-label="答题位置">
        {round.parts.map((_, i) => {
          const value = round.parts[selected[i]];
          const verdict = result
            ? matched(i)
              ? 'correct'
              : 'wrong'
            : undefined;
          const label = value
            ? `第 ${i + 1} 格：${value}`
            : `第 ${i + 1} 格，未填写`;
          return (
            <button
              className={styles.puzzleSlot}
              key={i}
              type="button"
              aria-label={
                value && verdict
                  ? `${label}（${verdict === 'correct' ? '正确' : '顺序有误'}）`
                  : label
              }
              disabled={!!result || !value}
              data-result={verdict}
              data-filled={!!value}
              onClick={() =>
                setSelected(current => current.filter((_, j) => i !== j))
              }
            >
              {value ?? `第 ${i + 1} 格`}
            </button>
          );
        })}
      </div>
      <div className={styles.tokens} role="group" aria-label="待选分句">
        {round.tokens.map(token => (
          <button
            key={token}
            type="button"
            className={styles.puzzleToken}
            disabled={!!result || selected.includes(token)}
            onClick={() =>
              setSelected(current =>
                current.includes(token) ? current : [...current, token]
              )
            }
          >
            {round.parts[token]}
          </button>
        ))}
      </div>
      {result && (
        <div className={styles.puzzleFeedback} role="status">
          <strong>
            {result.correct
              ? `本轮正确，获得 ${result.points} 分！`
              : result.expired
                ? '时间到'
                : '顺序有误'}
          </strong>
          {!result.correct && <p>正确经文：{round.text}</p>}
        </div>
      )}
      {syncError && <p role="alert">{syncError}</p>}
      <footer className={styles.puzzleActions}>
        {!online && (
          <button className={styles.button} type="button" onClick={onExit}>
            结束挑战
          </button>
        )}
        {result ? (
          <button
            className={styles.primaryButton}
            type="button"
            disabled={syncing}
            onClick={() => void advance()}
          >
            {syncing
              ? '正在同步…'
              : !online && !result.correct
                ? '重新挑战'
                : last
                  ? '查看结果'
                  : '继续'}
          </button>
        ) : (
          <button
            className={styles.primaryButton}
            type="button"
            onClick={submit}
          >
            完成
          </button>
        )}
      </footer>
    </>
  );
}
