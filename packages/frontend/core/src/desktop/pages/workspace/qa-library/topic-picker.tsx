import { ArrowDownSmallIcon, SearchIcon } from '@blocksuite/icons/rc';
import { useId, useRef, useState } from 'react';

import * as common from '../recitation/recitation.css';
import { ChapterOptions, StudyDialog } from '../study-picker';
import * as pickerStyles from '../study-picker.css';
import type { Chapter, Topic } from './library';
import * as styles from './qa-library.css';

function searchKey(value: string) {
  return value
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[\s~～–—]/gu, '-')
    .replace(/-+/gu, '-');
}

export function ChapterPicker({
  chapters,
  selected,
  onClose,
  onPick,
}: {
  chapters: Chapter[];
  selected?: string;
  onClose: () => void;
  onPick: (id: string) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  function pick(id: string) {
    list.current?.closest('dialog')?.close();
    onPick(id);
  }

  return (
    <StudyDialog title="选择一级分类" onClose={onClose}>
      <div className={styles.topicPickerToolbar}>
        <button
          type="button"
          className={pickerStyles.option}
          aria-pressed={!selected}
          onClick={() => pick('')}
        >
          全部章节
        </button>
      </div>
      <div className={pickerStyles.optionList} ref={list}>
        <ChapterOptions chapters={chapters} selected={selected} onPick={pick} />
      </div>
    </StudyDialog>
  );
}

export function TopicPicker({
  chapters,
  topics,
  selected,
  onClose,
  onPick,
}: {
  chapters: Chapter[];
  topics: Topic[];
  selected?: string;
  onClose: () => void;
  onPick: (id: string) => void;
}) {
  const [chapterId, setChapterId] = useState(
    () =>
      topics.find(topic => topic.id === selected)?.chapterId ??
      chapters[0]?.id ??
      ''
  );
  const [query, setQuery] = useState('');
  const [showChapters, setShowChapters] = useState(false);
  const chapterButton = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const listId = useId();
  const currentChapter = chapters.find(chapter => chapter.id === chapterId);
  const words = query.trim().split(/\s+/u).filter(Boolean).map(searchKey);
  const groups = chapters
    .filter(chapter => words.length > 0 || chapter.id === chapterId)
    .map(chapter => ({
      chapter,
      topics: topics.filter(topic => {
        if (topic.chapterId !== chapter.id) return false;
        const label = searchKey(`${chapter.name} ${topic.name}`);
        return words.every(word => label.includes(word));
      }),
    }))
    .filter(group => group.topics.length > 0);

  function pick(id: string) {
    list.current?.closest('dialog')?.close();
    onPick(id);
  }

  return (
    <StudyDialog title="选择二级分类" onClose={onClose}>
      <label className={styles.topicSearch}>
        <SearchIcon aria-hidden="true" />
        <input
          type="search"
          aria-label="搜索小类"
          placeholder="搜索章节或经文，如 启 3:1"
          value={query}
          onKeyDown={event => {
            if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.currentTarget.closest('dialog')?.close();
            }
          }}
          onChange={event => {
            setQuery(event.target.value);
            setShowChapters(false);
            if (list.current) list.current.scrollTop = 0;
          }}
        />
      </label>
      <div className={styles.topicPickerToolbar}>
        {chapters.length > 1 && words.length === 0 ? (
          <button
            className={`${common.button} ${styles.chapterToggle}`}
            type="button"
            ref={chapterButton}
            aria-controls={listId}
            aria-expanded={showChapters}
            onClick={() => {
              setShowChapters(value => !value);
              if (list.current) list.current.scrollTop = 0;
            }}
          >
            <span>{currentChapter?.name ?? '章节'}</span>
            <span>{showChapters ? '返回小类' : '切换章节'}</span>
            <ArrowDownSmallIcon aria-hidden="true" />
          </button>
        ) : (
          <span className={styles.topicHint} role="status">
            {words.length > 0
              ? `找到 ${groups.reduce((count, group) => count + group.topics.length, 0)} 个小类`
              : chapters[0]?.name}
          </span>
        )}
        <button
          type="button"
          className={pickerStyles.option}
          aria-pressed={!selected}
          onClick={() => pick('')}
        >
          全部小类
        </button>
      </div>
      <div className={pickerStyles.optionList} id={listId} ref={list}>
        {showChapters ? (
          <ChapterOptions
            chapters={chapters}
            selected={chapterId}
            onPick={id => {
              setChapterId(id);
              setShowChapters(false);
              chapterButton.current?.focus();
              if (list.current) list.current.scrollTop = 0;
            }}
          />
        ) : groups.length === 0 ? (
          <p className={styles.topicHint}>
            {words.length > 0 ? '没有找到匹配的小类。' : '本章还没有小类。'}
          </p>
        ) : (
          groups.map(group => (
            <section className={styles.topicSection} key={group.chapter.id}>
              <h3>{group.chapter.name}</h3>
              <div className={styles.topicOptions}>
                {group.topics.map(topic => (
                  <button
                    className={pickerStyles.option}
                    key={topic.id}
                    type="button"
                    aria-pressed={topic.id === selected}
                    onClick={() => pick(topic.id)}
                  >
                    {topic.name}
                  </button>
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </StudyDialog>
  );
}
