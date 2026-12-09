import {
  type CSSProperties,
  type FormEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';

import { ChapterPicker } from './chapter-picker';
import { EdgeNavigation } from './edge-navigation';
import * as styles from './reader.css';
import {
  adjacentChapter,
  books,
  chapterVerses,
  formatVerses,
  type Passage,
  parseReference,
  preferencesKey,
  readPreferences,
  searchVerses,
  type Verse,
  verseKey,
  versesByKey,
} from './scripture';

const pageSize = 50;

function Highlight({ text, query }: { text: string; query: string }) {
  const words = query.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return text;
  const escaped = words.map(word =>
    word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  );
  const pattern = new RegExp(`(${escaped.join('|')})`, 'gi');
  return text
    .split(pattern)
    .map((part, index) =>
      words.some(
        word => word.toLocaleLowerCase() === part.toLocaleLowerCase()
      ) ? (
        <mark key={index}>{part}</mark>
      ) : (
        part
      )
    );
}

export function BibleReader({ compact = false }: { compact?: boolean }) {
  const id = useId();
  const [preferences, setPreferences] = useState(readPreferences);
  const [passage, setPassage] = useState<Passage>(() => ({
    book: preferences.book,
    chapter: preferences.chapter,
  }));
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [testament, setTestament] = useState('all');
  const [bookFilter, setBookFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [reviewing, setReviewing] = useState(false);
  const [message, setMessage] = useState('');
  const [manualCopy, setManualCopy] = useState('');
  const [copying, setCopying] = useState(false);
  const [located, setLocated] = useState<Passage | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const copyDialogRef = useRef<HTMLDialogElement>(null);
  const copyTextRef = useRef<HTMLTextAreaElement>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const book = books[passage.book - 1];
  const results = useMemo(
    () => searchVerses(query, testament, bookFilter),
    [query, testament, bookFilter]
  );
  const selectedVerses = useMemo(
    () => [...selected].map(key => versesByKey.get(key)!),
    [selected]
  );
  const reading = chapterVerses(passage);
  const visible = query
    ? results.slice((page - 1) * pageSize, page * pageSize)
    : reading;
  const pageCount = Math.max(1, Math.ceil(results.length / pageSize));
  const previous = adjacentChapter(passage, -1);
  const next = adjacentChapter(passage, 1);

  useEffect(() => {
    if (compact) return;
    try {
      localStorage.setItem(
        preferencesKey,
        JSON.stringify({
          ...preferences,
          book: passage.book,
          chapter: passage.chapter,
        })
      );
    } catch {
      // Reading remains available when browser storage is unavailable.
    }
  }, [compact, preferences, passage.book, passage.chapter]);

  useEffect(() => {
    const root = scrollRef.current;
    if (passage.verse && !query) {
      root
        ?.querySelector(`[data-verse="${passage.verse}"]`)
        ?.scrollIntoView({ block: 'center' });
    } else {
      root?.scrollTo({ top: 0 });
    }
  }, [passage, query, page, testament, bookFilter]);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(''), 4500);
    return () => clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    if (manualCopy) {
      copyDialogRef.current?.showModal();
      copyTextRef.current?.select();
    }
  }, [manualCopy]);

  useEffect(() => {
    if (!located) return;
    const timer = setTimeout(() => setLocated(null), 1500);
    return () => clearTimeout(timer);
  }, [located]);

  function navigate(target: Passage) {
    setLocated(target.verse ? target : null);
    setPassage(target);
    setQuery('');
    setInput('');
    setPage(1);
    setMessage('');
  }

  function search(event: FormEvent) {
    event.preventDefault();
    const value = input.trim();
    if (!value) {
      setQuery('');
      return;
    }
    const reference = parseReference(value);
    if (reference && 'error' in reference) {
      setMessage(reference.error);
    } else if (reference) {
      navigate(reference);
      if (compact && reference.verse !== undefined) {
        const first = reference.verse;
        const last = reference.end ?? first;
        setSelected(
          current =>
            new Set([
              ...current,
              ...chapterVerses(reference)
                .filter(verse => verse.verse >= first && verse.verse <= last)
                .map(verseKey),
            ])
        );
      }
    } else {
      setQuery(value);
      setPage(1);
      setMessage('');
    }
  }

  function toggleVerse(verse: Verse) {
    setSelected(current => {
      const updated = new Set(current);
      const key = verseKey(verse);
      if (updated.has(key)) updated.delete(key);
      else updated.add(key);
      return updated;
    });
  }

  async function copy(selection: Verse[]) {
    if (!selection.length || copying) return;
    setCopying(true);
    const text = formatVerses(selection);
    try {
      await navigator.clipboard.writeText(text);
      setMessage(`已复制 ${selection.length} 节经文`);
    } catch {
      setManualCopy(text);
    } finally {
      setCopying(false);
    }
  }

  return (
    <section
      className={styles.root}
      data-compact={compact}
      aria-label="读经"
      tabIndex={0}
      onKeyDown={event => {
        const target = event.target as HTMLElement;
        if (
          target.closest(
            'input, select, textarea, dialog, summary, [popover]'
          ) ||
          target.isContentEditable ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          query ||
          reviewing
        )
          return;
        const destination =
          event.key === 'ArrowLeft'
            ? previous
            : event.key === 'ArrowRight'
              ? next
              : null;
        if (destination) {
          event.preventDefault();
          navigate(destination);
        }
      }}
    >
      <div className={styles.toolbar}>
        <div className={styles.controls}>
          <ChapterPicker passage={passage} onNavigate={navigate} />
          {!compact && (
            <details className={styles.settings}>
              <summary>阅读设置</summary>
              <div className={styles.settingsPanel}>
                <label htmlFor={`${id}-font-size`}>
                  字号 {preferences.fontSize}
                </label>
                <input
                  id={`${id}-font-size`}
                  type="range"
                  min={16}
                  max={36}
                  value={preferences.fontSize}
                  onChange={event =>
                    setPreferences(current => ({
                      ...current,
                      fontSize: Number(event.target.value),
                    }))
                  }
                />
                <label>
                  <input
                    type="checkbox"
                    checked={preferences.showNumbers}
                    onChange={event =>
                      setPreferences(current => ({
                        ...current,
                        showNumbers: event.target.checked,
                      }))
                    }
                  />
                  显示节号
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={preferences.verseLines}
                    onChange={event =>
                      setPreferences(current => ({
                        ...current,
                        verseLines: event.target.checked,
                      }))
                    }
                  />
                  逐节分段
                </label>
              </div>
            </details>
          )}
        </div>
        <form className={styles.search} role="search" onSubmit={search}>
          <input
            aria-label="搜索经文或定位"
            placeholder="搜索经文或输入 约3:16"
            value={input}
            onChange={event => setInput(event.target.value)}
            type="search"
            maxLength={200}
          />
          <button type="submit">搜索</button>
        </form>
      </div>

      {query && (
        <div className={styles.searchFilters}>
          <select
            aria-label="搜索范围"
            value={testament}
            onChange={event => {
              setTestament(event.target.value);
              setBookFilter('all');
              setPage(1);
            }}
          >
            <option value="all">全部经文</option>
            <option>旧约</option>
            <option>新约</option>
          </select>
          <select
            aria-label="搜索卷名"
            value={bookFilter}
            onChange={event => {
              setBookFilter(event.target.value);
              setPage(1);
            }}
          >
            <option value="all">全部卷名</option>
            {books
              .filter(
                item => testament === 'all' || item.testament === testament
              )
              .map(item => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
          </select>
          <button type="button" onClick={() => navigate(passage)}>
            返回阅读
          </button>
        </div>
      )}

      <div className={styles.readingFrame}>
        {!query && (
          <EdgeNavigation
            label="章节翻页"
            previousLabel="上一章"
            nextLabel="下一章"
            previousDisabled={!previous}
            nextDisabled={!next}
            onPrevious={() => previous && navigate(previous)}
            onNext={() => next && navigate(next)}
          />
        )}
        <div className={styles.scroll} ref={scrollRef}>
          <article
            className={styles.reading}
            style={
              {
                '--bible-font-size': `${compact ? Math.min(18, preferences.fontSize) : preferences.fontSize}px`,
              } as CSSProperties
            }
            onTouchStart={event => {
              const touch = event.touches[0];
              touchStartRef.current =
                event.touches.length === 1
                  ? { x: touch.clientX, y: touch.clientY }
                  : null;
            }}
            onTouchCancel={() => {
              touchStartRef.current = null;
            }}
            onTouchEnd={event => {
              const start = touchStartRef.current;
              touchStartRef.current = null;
              if (!start || query || window.getSelection()?.toString()) return;
              const touch = event.changedTouches[0];
              const dx = touch.clientX - start.x;
              if (
                Math.abs(dx) < 80 ||
                Math.abs(dx) < Math.abs(touch.clientY - start.y) * 2
              )
                return;
              const destination = dx < 0 ? next : previous;
              if (destination) navigate(destination);
            }}
          >
            <header className={styles.chapterHeader}>
              <h1>{query ? '搜索结果' : `${book.name} ${passage.chapter}`}</h1>
              <p>
                {query
                  ? `“${query}” · ${results.length} 节经文`
                  : `${book.testament} · 共 ${reading.length} 节`}
              </p>
            </header>
            {query && !results.length && (
              <p className={styles.empty}>
                没有找到相关经文，请尝试其他关键词。
              </p>
            )}
            <div
              data-lines={compact || !!query || preferences.verseLines}
              data-search={!!query}
              data-numbers={preferences.showNumbers}
              className={styles.verses}
            >
              {visible.map(verse => (
                <span
                  key={verseKey(verse)}
                  data-verse={verse.verse}
                  data-selected={selected.has(verseKey(verse))}
                  data-located={
                    !query &&
                    located?.verse !== undefined &&
                    verse.verse >= located.verse &&
                    verse.verse <= (located.end ?? located.verse)
                  }
                  className={styles.verse}
                >
                  <span
                    role="button"
                    tabIndex={0}
                    className={styles.verseText}
                    aria-label={`${query && !compact ? '阅读' : '选择'}${books[verse.book - 1].name}${verse.chapter}章${verse.verse}节`}
                    aria-pressed={
                      query && !compact
                        ? undefined
                        : selected.has(verseKey(verse))
                    }
                    onClick={() => {
                      if (window.getSelection()?.toString()) return;
                      if (query && !compact)
                        navigate({ ...verse, end: verse.verse });
                      else toggleVerse(verse);
                    }}
                    onKeyDown={event => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        if (query && !compact)
                          navigate({ ...verse, end: verse.verse });
                        else toggleVerse(verse);
                      }
                    }}
                  >
                    <span
                      className={styles.verseNumber}
                      data-hidden={!query && !preferences.showNumbers}
                    >
                      {query
                        ? `${books[verse.book - 1].name} ${verse.chapter}:${verse.verse}`
                        : verse.verse}
                    </span>
                    <span className={styles.verseBody}>
                      <Highlight text={verse.text.trimStart()} query={query} />
                    </span>
                  </span>
                </span>
              ))}
            </div>
            {query && (
              <nav className={styles.pagination} aria-label="搜索结果翻页">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage(current => current - 1)}
                >
                  上一页
                </button>
                <span>
                  第 {page} / {pageCount} 页
                </span>
                <button
                  type="button"
                  disabled={page >= pageCount}
                  onClick={() => setPage(current => current + 1)}
                >
                  下一页
                </button>
              </nav>
            )}
          </article>
        </div>
      </div>

      {reviewing && (
        <aside className={styles.selectionReview} aria-label="已选经文">
          <div className={styles.reviewHeader}>
            <strong>已选经文</strong>
            <button type="button" onClick={() => setReviewing(false)}>
              收起
            </button>
          </div>
          {selectedVerses.length ? (
            selectedVerses.map(verse => (
              <div className={styles.reviewVerse} key={verseKey(verse)}>
                <p>{formatVerses([verse])}</p>
                <button
                  type="button"
                  aria-label={`移除${books[verse.book - 1].name}${verse.chapter}章${verse.verse}节`}
                  onClick={() => toggleVerse(verse)}
                >
                  移除
                </button>
              </div>
            ))
          ) : (
            <p>还没有选择经文。</p>
          )}
        </aside>
      )}

      <footer className={styles.footer}>
        <div className={styles.controls}>
          <button
            type="button"
            disabled={!selected.size}
            onClick={() => setReviewing(current => !current)}
          >
            已选 {selected.size} 节
          </button>
          <button
            type="button"
            disabled={!selected.size || copying}
            onClick={() => {
              void copy(selectedVerses);
            }}
          >
            复制所选
          </button>
          <button
            type="button"
            disabled={!selected.size}
            onClick={() => setSelected(new Set())}
          >
            清空
          </button>
        </div>
        <button
          type="button"
          disabled={!!query || copying}
          onClick={() => {
            void copy(reading);
          }}
        >
          复制本章
        </button>
      </footer>
      <div role="status" aria-live="polite" className={styles.status}>
        {message}
      </div>

      {manualCopy && (
        <dialog
          ref={copyDialogRef}
          className={styles.copyDialog}
          aria-labelledby={`${id}-copy-title`}
          onClose={() => setManualCopy('')}
        >
          <h2 id={`${id}-copy-title`}>复制经文</h2>
          <p>经文已选中，请长按复制或按 Ctrl+C（Mac 使用 ⌘C）。</p>
          <textarea
            ref={copyTextRef}
            aria-label="待复制经文"
            value={manualCopy}
            readOnly
          />
          <button type="button" onClick={() => copyDialogRef.current?.close()}>
            关闭
          </button>
        </dialog>
      )}
    </section>
  );
}
