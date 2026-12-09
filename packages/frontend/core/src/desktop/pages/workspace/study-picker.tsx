import { type ReactNode, useEffect, useId, useRef } from 'react';

import * as common from './recitation/recitation.css';
import * as styles from './study-picker.css';

const isBackdropEvent = ({
  currentTarget,
  target,
  clientX,
  clientY,
}: {
  currentTarget: HTMLDialogElement;
  target: EventTarget;
  clientX: number;
  clientY: number;
}) => {
  if (target !== currentTarget) return false;
  const { left, top, right, bottom } = currentTarget.getBoundingClientRect();
  return (
    clientX < left || clientX >= right || clientY < top || clientY >= bottom
  );
};

export function StudyDialog({
  title,
  onClose,
  children,
  className,
  dismissOnBackdrop = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  dismissOnBackdrop?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pointerStartedOnBackdrop = useRef(false);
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
      onPointerDown={event => {
        pointerStartedOnBackdrop.current =
          dismissOnBackdrop && event.button === 0 && isBackdropEvent(event);
      }}
      onClick={event => {
        if (!pointerStartedOnBackdrop.current) return;
        pointerStartedOnBackdrop.current = false;
        if (isBackdropEvent(event)) {
          event.currentTarget.close();
        }
      }}
    >
      <header className={styles.dialogHeader}>
        <h2 id={id}>{title}</h2>
        {!dismissOnBackdrop && (
          <button
            className={common.button}
            type="button"
            onClick={() => dialog.current?.close()}
          >
            关闭
          </button>
        )}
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
