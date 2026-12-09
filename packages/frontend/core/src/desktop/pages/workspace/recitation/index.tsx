import { ViewBody, ViewIcon, ViewTitle } from '@affine/core/modules/workbench';
import { ArrowDownSmallIcon, DoneIcon, ResetIcon } from '@blocksuite/icons/rc';
import { useId, useRef, useState } from 'react';

import { ChapterOptions, StudyDialog } from '../study-picker';
import * as pickerStyles from '../study-picker.css';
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
const chapters = Array.from({ length: chapterCount }, (_, index) => ({
  id: index + 1,
  name: `第 ${index + 1} 章`,
}));

export function RecitationPage() {
  const id = useId();
  const [chapter, setChapter] = useState(1);
  const [choosingChapter, setChoosingChapter] = useState(false);
  const [writingMode, setWritingMode] = useState<WritingMode>('cloze');
  const [showPuzzle, setShowPuzzle] = useState(false);
  const [exercise, setExercise] = useState(() => makeExercise(1, 'cloze'));
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState(false);
  const firstVerse = useRef<HTMLDivElement>(null);
  const chapterList = useRef<HTMLDivElement>(null);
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
            <button
              className={styles.button}
              type="button"
              aria-haspopup="dialog"
              aria-label={`选择启示录章节：第 ${chapter} 章`}
              onClick={() => setChoosingChapter(true)}
            >
              第 {chapter} 章
              <ArrowDownSmallIcon aria-hidden="true" />
            </button>
          )}
        </header>
        {choosingChapter && mode !== 'puzzle' && (
          <StudyDialog
            title="选择启示录章节"
            onClose={() => setChoosingChapter(false)}
          >
            <div className={pickerStyles.optionList} ref={chapterList}>
              <ChapterOptions
                chapters={chapters}
                selected={chapter}
                onPick={next => {
                  chapterList.current?.closest('dialog')?.close();
                  setChoosingChapter(false);
                  if (next !== chapter) reset(next, mode);
                }}
              />
            </div>
          </StudyDialog>
        )}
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
