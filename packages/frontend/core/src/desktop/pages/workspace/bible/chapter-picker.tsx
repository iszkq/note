import { useEffect, useId, useRef, useState } from 'react';

import * as styles from './reader.css';
import { books, type Passage } from './scripture';

export function ChapterPicker({
  passage,
  onNavigate,
}: {
  passage: Passage;
  onNavigate: (passage: Passage) => void;
}) {
  const id = useId();
  const popoverRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [pendingBook, setPendingBook] = useState(passage.book);
  const [open, setOpen] = useState(false);
  const book = books[pendingBook - 1];

  useEffect(() => {
    const close = () => popoverRef.current?.hidePopover();
    window.addEventListener('resize', close);
    return () => window.removeEventListener('resize', close);
  }, []);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={styles.locationTrigger}
        popoverTarget={id}
        aria-label="选择卷章"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setPendingBook(passage.book);
          const trigger = triggerRef.current!.getBoundingClientRect();
          const panel = popoverRef.current!;
          const root = triggerRef
            .current!.closest('section')!
            .getBoundingClientRect();
          const width = Math.min(640, root.width - 32, window.innerWidth - 32);
          panel.dataset.compact = String(width < 360);
          panel.style.width = `${width}px`;
          panel.style.left = `${Math.max(16, Math.min(trigger.left, window.innerWidth - width - 16))}px`;
          const top = Math.min(trigger.bottom + 8, window.innerHeight - 160);
          panel.style.top = `${Math.max(16, top)}px`;
          panel.style.maxHeight = `${window.innerHeight - Math.max(16, top) - 16}px`;
        }}
      >
        <span>
          {books[passage.book - 1].name} {passage.chapter} 章
        </span>
        <span className={styles.dropdownChevron} aria-hidden="true" />
      </button>
      <div
        id={id}
        ref={popoverRef}
        popover="auto"
        className={styles.chapterPicker}
        aria-label="卷章目录"
        onToggle={event => {
          setOpen(event.newState === 'open');
        }}
      >
        {['旧约', '新约'].map(testament => (
          <section
            key={testament}
            className={styles.pickerColumn}
            aria-label={testament}
          >
            <h2>{testament}</h2>
            <div className={styles.pickerScroll}>
              {books
                .filter(item => item.testament === testament)
                .map(item => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={pendingBook === item.id}
                    onClick={() => setPendingBook(item.id)}
                  >
                    {item.name}
                  </button>
                ))}
            </div>
          </section>
        ))}
        <section className={styles.pickerColumn} aria-label="章节">
          <h2>{book.name}</h2>
          <div className={styles.pickerScroll}>
            <div className={styles.chapterGrid}>
              {book.chapters.map((_, index) => (
                <button
                  key={index}
                  type="button"
                  aria-label={`${book.name}第${index + 1}章`}
                  aria-current={
                    passage.book === book.id && passage.chapter === index + 1
                      ? 'true'
                      : undefined
                  }
                  onClick={() => {
                    onNavigate({ book: book.id, chapter: index + 1 });
                    popoverRef.current?.hidePopover();
                    triggerRef.current?.focus();
                  }}
                >
                  {index + 1}
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
