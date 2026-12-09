import { useEffect, useId, useState } from 'react';

import {
  type PuzzleVerse,
  puzzleVerses,
  shuffled,
  shuffleParts,
} from './exercise';
import * as styles from './recitation.css';

const difficulties = [
  { label: '简单', seconds: 25 },
  { label: '一般', seconds: 17 },
  { label: '高手', seconds: 10 },
];

type Round = {
  verse: PuzzleVerse;
  tokenOrder: number[];
  deadline: number;
};
type Session = {
  questions: PuzzleVerse[];
  index: number;
  score: number;
  round: Round;
  result?: boolean;
};

function makeRound(verse: PuzzleVerse, seconds: number): Round {
  return {
    verse,
    tokenOrder: shuffleParts(verse.parts),
    deadline: Date.now() + seconds * 1000,
  };
}

export function Puzzle() {
  const difficultyGroup = useId();
  const [count, setCount] = useState('10');
  const [seconds, setSeconds] = useState(25);
  const [session, setSession] = useState<Session>();
  const [selected, setSelected] = useState<number[]>([]);
  const [timeLeft, setTimeLeft] = useState(25);
  const [finished, setFinished] = useState(false);
  const round = session?.round;
  const playing = !!round && session?.result === undefined;

  useEffect(() => {
    if (!round || !playing) return;
    const timer = window.setInterval(() => {
      const remaining = Math.max(
        0,
        Math.ceil((round.deadline - Date.now()) / 1000)
      );
      setTimeLeft(remaining);
      if (!remaining) {
        setSession(current =>
          current?.round === round && current.result === undefined
            ? { ...current, result: false }
            : current
        );
      }
    }, 200);
    return () => window.clearInterval(timer);
  }, [playing, round]);

  function start() {
    const questions = shuffled(puzzleVerses).slice(0, Number(count));
    if (!questions.length) return;
    setSelected([]);
    setTimeLeft(seconds);
    setFinished(false);
    setSession({
      questions,
      index: 0,
      score: 0,
      round: makeRound(questions[0], seconds),
    });
  }

  function submit() {
    if (!session || !playing) return;
    const { verse, deadline } = session.round;
    const remaining = Math.max(0, (deadline - Date.now()) / 1000);
    const correct =
      remaining > 0 &&
      verse.parts.every((part, index) => part === verse.parts[selected[index]]);
    setSession({
      ...session,
      result: correct,
      score:
        session.score +
        (correct ? verse.parts.length * 10 + Math.round(remaining * 2) : 0),
    });
  }

  function advance() {
    if (!session) return;
    const next = session.index + 1;
    if (next === session.questions.length) {
      setFinished(true);
      return;
    }
    setSelected([]);
    setTimeLeft(seconds);
    setSession({
      ...session,
      index: next,
      round: makeRound(session.questions[next], seconds),
      result: undefined,
    });
  }

  if (!session) {
    return (
      <form
        className={styles.puzzlePanel}
        onSubmit={event => {
          event.preventDefault();
          start();
        }}
      >
        <h2>QSL 拼拼乐</h2>
        <p>在倒计时结束前，把打散的经文分句排回原来的顺序。</p>
        <label className={styles.count}>
          挑战节数
          <input
            type="number"
            required
            min={1}
            max={puzzleVerses.length}
            value={count}
            onChange={event => setCount(event.target.value)}
          />
        </label>
        <fieldset className={styles.difficulty}>
          <legend>每题限时</legend>
          {difficulties.map(option => (
            <label key={option.seconds}>
              <input
                type="radio"
                name={difficultyGroup}
                checked={seconds === option.seconds}
                onChange={() => setSeconds(option.seconds)}
              />
              {option.label} · {option.seconds} 秒
            </label>
          ))}
        </fieldset>
        <div>
          <button type="submit" className={styles.primaryButton}>
            开始挑战
          </button>
        </div>
      </form>
    );
  }

  if (finished) {
    return (
      <section className={styles.puzzlePanel}>
        <h2>挑战完成</h2>
        <p role="status">
          共 {session.questions.length} 节，获得 {session.score} 分。
        </p>
        <div>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={() => setSession(undefined)}
          >
            再玩一次
          </button>
        </div>
      </section>
    );
  }

  const { verse, tokenOrder } = session.round;
  return (
    <section className={styles.puzzlePanel}>
      <div className={styles.roundHeader}>
        <div>
          <p>
            {session.index + 1} / {session.questions.length} 节
          </p>
          <h2>启示录 {verse.reference}</h2>
        </div>
        <div className={styles.roundStats}>
          <span>{session.score} 分</span>
          {playing && <strong role="timer">{timeLeft} 秒</strong>}
        </div>
      </div>
      <div className={styles.puzzleArea} aria-label="已选经文">
        {selected.length ? (
          selected.map((token, index) => (
            <button
              type="button"
              className={styles.puzzleToken}
              key={token}
              disabled={!playing}
              onClick={() =>
                setSelected(current => current.filter((_, i) => i !== index))
              }
            >
              {verse.parts[token]}
            </button>
          ))
        ) : (
          <p>依次点选下方分句</p>
        )}
      </div>
      {playing ? (
        <div className={styles.tokens} aria-label="待选经文">
          {tokenOrder.map(token => (
            <button
              type="button"
              className={styles.puzzleToken}
              disabled={selected.includes(token)}
              key={token}
              onClick={() => setSelected(current => [...current, token])}
            >
              {verse.parts[token]}
            </button>
          ))}
        </div>
      ) : (
        <div className={styles.puzzleFeedback} role="status">
          <strong>
            {session.result
              ? '顺序正确'
              : timeLeft === 0
                ? '时间到'
                : '顺序有误'}
          </strong>
          <p>{verse.text}</p>
        </div>
      )}
      <footer className={styles.puzzleActions}>
        <button
          type="button"
          className={styles.button}
          onClick={() => setSession(undefined)}
        >
          结束挑战
        </button>
        {playing ? (
          <button
            type="button"
            className={styles.primaryButton}
            disabled={selected.length !== verse.parts.length}
            onClick={submit}
          >
            检查顺序
          </button>
        ) : (
          <button
            type="button"
            className={styles.primaryButton}
            onClick={advance}
          >
            {session.index + 1 === session.questions.length
              ? '查看结果'
              : '下一节'}
          </button>
        )}
      </footer>
    </section>
  );
}
