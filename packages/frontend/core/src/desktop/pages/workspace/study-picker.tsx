import { type ReactNode, useEffect, useId, useRef } from 'react';

import * as common from './recitation/recitation.css';
import * as styles from './study-picker.css';

export function StudyDialog({
  title,
  onClose,
  children,
  className,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className={className ? `${styles.dialog} ${className}` : styles.dialog}
      aria-labelledby={id}
      onClose={onClose}
    >
      <header className={styles.dialogHeader}>
        <h2 id={id}>{title}</h2>
        <button
          className={common.button}
          type="button"
          onClick={() => dialog.current?.close()}
        >
          关闭
        </button>
      </header>
      {children}
    </dialog>
  );
}

export function ChapterOptions<Id extends string | number>({
  chapters,
  selected,
  onPick,
}: {
  chapters: { id: Id; name: string }[];
  selected?: Id;
  onPick: (id: Id) => void;
}) {
  return (
    <div className={styles.optionGrid} role="group" aria-label="章节列表">
      {chapters.map(chapter => (
        <button
          key={chapter.id}
          type="button"
          className={styles.option}
          aria-pressed={chapter.id === selected}
          onClick={() => onPick(chapter.id)}
        >
          {chapter.name}
        </button>
      ))}
    </div>
  );
}
