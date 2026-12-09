import { ViewBody, ViewIcon, ViewTitle } from '@affine/core/modules/workbench';
import { ArrowDownSmallIcon, DoneIcon, ResetIcon } from '@blocksuite/icons/rc';
import { useId, useRef, useState } from 'react';

import {
  blankKey,
  chapterCount,
  isCorrect,
  makeExercise,
  type WritingMode,
} from './exercise';
import { Puzzle } from './puzzle';
import * as styles from './recitation.css';

type PracticeMode = WritingMode | 'puzzle';
const modes: { value: PracticeMode; label: string }[] = [
  { value: 'cloze', label: '随机填空' },
  { value: 'recite', label: '全章默写' },
  { value: 'puzzle', label: 'QSL 拼拼乐' },
];

export function RecitationPage() {
  const id = useId();
  const [chapter, setChapter] = useState(1);
  const [writingMode, setWritingMode] = useState<WritingMode>('cloze');
  const [showPuzzle, setShowPuzzle] = useState(false);
  const [exercise, setExercise] = useState(() => makeExercise(1, 'cloze'));
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState(false);
  const firstVerse = useRef<HTMLDivElement>(null);
  const mode = showPuzzle ? 'puzzle' : writingMode;
  const fields = exercise.flatMap(({ verse, chunks }) =>
    chunks.flatMap((chunk, index) =>
      chunk.blank ? [{ answer: chunk.text, key: blankKey(verse, index) }] : []
    )
  );
  const completed = fields.filter(({ key }) => answers[key]?.trim()).length;
  const correct = checked
    ? fields.filter(({ answer, key }) => isCorrect(answers[key] ?? '', answer))
        .length
    : 0;

  function reset(nextChapter: number, nextMode: WritingMode) {
    setExercise(makeExercise(nextChapter, nextMode));
    setChapter(nextChapter);
    setWritingMode(nextMode);
    setShowPuzzle(false);
    setAnswers({});
    setChecked(false);
  }

  return (
    <section className={styles.page} aria-label="启示录背诵默写">
      <div className={styles.content}>
        <header className={styles.header}>
          <h1>启示录背诵默写</h1>
          {mode !== 'puzzle' && (
            <label className={styles.select}>
              <select
                aria-label="选择启示录章节"
                value={chapter}
                onChange={event => reset(Number(event.target.value), mode)}
              >
                {Array.from({ length: chapterCount }, (_, index) => (
                  <option key={index} value={index + 1}>
                    第 {index + 1} 章
                  </option>
                ))}
              </select>
              <ArrowDownSmallIcon aria-hidden="true" />
            </label>
          )}
        </header>
        <div className={styles.modeToolbar}>
          <div className={styles.modeList} role="group" aria-label="练习模式">
            {modes.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={mode === value}
                onClick={() => {
                  if (value === mode) return;
                  if (value === 'puzzle' || value === writingMode) {
                    setShowPuzzle(value === 'puzzle');
                  } else {
                    reset(chapter, value);
                  }
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {mode !== 'puzzle' && (
            <button
              type="button"
              className={styles.button}
              onClick={() => {
                reset(chapter, mode);
                firstVerse.current?.scrollIntoView({ block: 'nearest' });
              }}
            >
              <ResetIcon aria-hidden="true" />
              重做
            </button>
          )}
        </div>

        {mode === 'puzzle' ? (
          <Puzzle />
        ) : (
          <>
            <div className={styles.exercise} ref={firstVerse}>
              {exercise.map(({ verse, chunks }) => (
                <article className={styles.verse} key={verse.verse}>
                  <span className={styles.reference}>
                    {chapter}:{verse.verse}
                  </span>
                  <div className={styles.verseText}>
                    {chunks.map(({ text, blank }, index) => {
                      if (!blank) return <span key={index}>{text}</span>;
                      const key = blankKey(verse, index);
                      const value = answers[key] ?? '';
                      const correctAnswer = isCorrect(value, text);
                      const result = checked
                        ? correctAnswer
                          ? 'correct'
                          : 'wrong'
                        : undefined;
                      const answerId = `${id}-answer-${key}`;
                      return (
                        <span className={styles.blank} key={index}>
                          <input
                            aria-label={`第 ${verse.verse} 节，第 ${chunks.slice(0, index + 1).filter(chunk => chunk.blank).length} 空`}
                            aria-invalid={result === 'wrong' || undefined}
                            aria-describedby={
                              result === 'wrong' ? answerId : undefined
                            }
                            autoComplete="off"
                            spellCheck={false}
                            data-result={result}
                            value={value}
                            style={{
                              width: `${Math.min(24, Math.max(4, Array.from(text.trim()).length + 1))}em`,
                            }}
                            onChange={event => {
                              setAnswers(current => ({
                                ...current,
                                [key]: event.target.value,
                              }));
                              setChecked(false);
                            }}
                          />
                          {result === 'wrong' && (
                            <span id={answerId} className={styles.correction}>
                              {text.trim()}
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </div>
                </article>
              ))}
            </div>
            <footer className={styles.checkBar}>
              <span role="status">
                {checked
                  ? `答对 ${correct} / ${fields.length} 空（${Math.round((correct / fields.length) * 100)}%）`
                  : `已填写 ${completed} / ${fields.length} 空`}
              </span>
              <button
                type="button"
                className={styles.primaryButton}
                disabled={fields.length === 0}
                onClick={() => setChecked(true)}
              >
                <DoneIcon aria-hidden="true" />
                检查答案
              </button>
            </footer>
          </>
        )}
      </div>
    </section>
  );
}

export const Component = () => (
  <>
    <ViewTitle title="背诵默写" />
    <ViewIcon icon="recitation" />
    <ViewBody>
      <RecitationPage />
    </ViewBody>
  </>
);
