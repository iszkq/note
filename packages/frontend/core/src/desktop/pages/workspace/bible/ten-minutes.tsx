import {
  type CSSProperties,
  Fragment,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';

import * as styles from './reader.css';
import { EdgeNavigation } from './edge-navigation';
import documents from './ten-minutes.json';

const progressKey = 'affine.bible.ten-minutes.v1';

function TenMinutesPicker({
  activeDocument,
  onChoose,
}: {
  activeDocument: (typeof documents)[number];
  onChoose: (documentId: string) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const currentRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const close = () => pickerRef.current?.hidePopover();
    window.addEventListener('resize', close);
    return () => window.removeEventListener('resize', close);
  }, []);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={styles.documentSelect}
        popoverTarget={id}
        aria-label="十分钟文档目录"
        aria-expanded={open}
        aria-controls={id}
        onClick={event => {
          const panel = pickerRef.current;
          if (!panel || open) return;
          const trigger = event.currentTarget.getBoundingClientRect();
          const width = Math.min(
            Math.max(300, trigger.width),
            window.innerWidth - 32
          );
          const roomBelow = window.innerHeight - trigger.bottom - 24;
          const roomAbove = trigger.top - 24;
          const openAbove = roomBelow < 200 && roomAbove > roomBelow;
          panel.style.width = `${width}px`;
          panel.style.left = `${Math.max(16, Math.min(trigger.left, window.innerWidth - width - 16))}px`;
          panel.style.top = openAbove ? 'auto' : `${trigger.bottom + 8}px`;
          panel.style.bottom = openAbove
            ? `${window.innerHeight - trigger.top + 8}px`
            : 'auto';
          panel.style.maxHeight = `${Math.max(0, Math.min(360, openAbove ? roomAbove : roomBelow))}px`;
        }}
      >
        <span className={styles.documentLabel}>{activeDocument.title}</span>
        <span className={styles.dropdownChevron} aria-hidden="true" />
      </button>
      <div
        id={id}
        ref={pickerRef}
        popover="auto"
        className={styles.documentPicker}
        role="group"
        aria-label="十分钟文档目录"
        onToggle={event => {
          const nextOpen = event.newState === 'open';
          setOpen(nextOpen);
          if (nextOpen) {
            currentRef.current?.scrollIntoView({ block: 'nearest' });
            currentRef.current?.focus({ preventScroll: true });
          }
        }}
      >
        {documents.map(document => (
          <button
            key={document.id}
            type="button"
            ref={activeDocument.id === document.id ? currentRef : undefined}
            aria-current={
              activeDocument.id === document.id ? 'true' : undefined
            }
            onClick={() => {
              onChoose(document.id);
              pickerRef.current?.hidePopover();
              triggerRef.current?.focus();
            }}
          >
            {document.title}
          </button>
        ))}
      </div>
    </>
  );
}

function readProgress() {
  const defaults = { documentId: documents[0].id, fontSize: 20 };
  try {
    const saved = JSON.parse(localStorage.getItem(progressKey) ?? 'null');
    if (!saved || typeof saved !== 'object') return defaults;
    return {
      documentId: documents.some(document => document.id === saved.documentId)
        ? (saved.documentId as string)
        : defaults.documentId,
      fontSize: Number.isInteger(saved.fontSize)
        ? Math.min(36, Math.max(16, saved.fontSize))
        : defaults.fontSize,
    };
  } catch {
    return defaults;
  }
}

function DocumentText({ text }: { text: string }) {
  let section = '';
  return text
    .split(/\r?\n\s*\r?\n|\r?\n(?=\s*(?:\*\*)?\d+[.、．])/)
    .filter(block => block.trim())
    .map((block, index) => {
      const heading = /^(?:\*\*)?(◆[^\r\n*]+)(?:\*\*)?$/.exec(block.trim());
      if (heading) {
        section = heading[1].slice(1).trim();
        return <h2 key={index}>{section}</h2>;
      }
      const point =
        section === '本论'
          ? /^(\*\*)?(\d+)[.、．]\s*(\*\*)?/.exec(block.trimStart())
          : null;
      const pointNumber = point ? Number(point[2]) : 0;
      const pointLabel =
        ['一', '二', '三', '四', '五', '六', '七', '八', '九'][
          pointNumber - 1
        ] ?? String(pointNumber);
      const content = point
        ? `${point[1] && !point[3] ? '**' : ''}${block.trimStart().slice(point[0].length)}`
        : block;
      return (
        <Fragment key={index}>
          {point && <h3>本论{pointLabel}</h3>}
          {content
            .split(/\r?\n/)
            .filter(paragraph => paragraph.trim())
            .map((paragraph, paragraphIndex) => (
              <p key={paragraphIndex}>
                {paragraph
                  .trim()
                  .split(/\*\*(.*?)\*\*/g)
                  .map((part, partIndex) =>
                    partIndex % 2 ? (
                      <strong key={partIndex}>{part}</strong>
                    ) : (
                      part.replace(/\*\*/g, '')
                    )
                  )}
              </p>
            ))}
        </Fragment>
      );
    });
}

export function TenMinutesReader() {
  const id = useId();
  const [progress, setProgress] = useState(readProgress);
  const scrollRef = useRef<HTMLDivElement>(null);
  const index = documents.findIndex(
    document => document.id === progress.documentId
  );
  const document = documents[index];

  useEffect(() => {
    try {
      localStorage.setItem(progressKey, JSON.stringify(progress));
    } catch {
      // The supplied documents remain readable without browser storage.
    }
  }, [progress]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [progress.documentId]);

  function navigate(documentId: string) {
    setProgress(current => ({ ...current, documentId }));
  }

  return (
    <section className={styles.root} aria-label="十分钟">
      <div className={styles.documentToolbar}>
        <TenMinutesPicker activeDocument={document} onChoose={navigate} />
        <details className={styles.settings}>
          <summary>阅读设置</summary>
          <div
            className={`${styles.settingsPanel} ${styles.documentSettingsPanel}`}
          >
            <label htmlFor={`${id}-font-size`}>字号 {progress.fontSize}</label>
            <input
              id={`${id}-font-size`}
              type="range"
              min={16}
              max={36}
              value={progress.fontSize}
              onChange={event =>
                setProgress(current => ({
                  ...current,
                  fontSize: Number(event.target.value),
                }))
              }
            />
          </div>
        </details>
      </div>
      <div className={styles.readingFrame}>
        <EdgeNavigation
          label="十分钟文档翻页"
          previousLabel="上一篇"
          nextLabel="下一篇"
          previousDisabled={index === 0}
          nextDisabled={index === documents.length - 1}
          onPrevious={() => navigate(documents[index - 1].id)}
          onNext={() => navigate(documents[index + 1].id)}
        />
        <div className={styles.scroll} ref={scrollRef}>
          <article
            className={`${styles.reading} ${styles.document}`}
            style={
              { '--bible-font-size': `${progress.fontSize}px` } as CSSProperties
            }
          >
            <header className={styles.chapterHeader}>
              <h1>{document.title}</h1>
              <p className={styles.documentProgress}>
                {index + 1} / {documents.length}
              </p>
            </header>
            <DocumentText text={document.text} />
          </article>
        </div>
      </div>
    </section>
  );
}
