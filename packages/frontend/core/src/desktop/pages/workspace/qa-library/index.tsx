import { ViewBody, ViewIcon, ViewTitle } from '@affine/core/modules/workbench';
import {
  ArrowDownSmallIcon,
  CopyIcon,
  DeleteIcon,
  EditIcon,
  PlusIcon,
  SearchIcon,
} from '@blocksuite/icons/rc';
import { useRef, useState } from 'react';

import * as common from '../recitation/recitation.css';
import { CategoryEditor, DeleteEntry, QuestionEditor } from './editor';
import {
  type Chapter,
  type Entry,
  nextOrder,
  type Question,
  type Topic,
  useLibrary,
} from './library';
import * as styles from './qa-library.css';
import { ChapterPicker, TopicPicker } from './topic-picker';

const pageSize = 20;

function QuestionCard({
  item,
  caption,
  onEdit,
  onDelete,
  onCopy,
}: {
  item: Question;
  caption: string;
  onEdit: () => void;
  onDelete: () => void;
  onCopy: (message: string) => void;
}) {
  return (
    <article className={styles.card}>
      <div className={styles.cardHeader}>
        <span>{caption}</span>
        <div className={styles.cardActions}>
          <button
            type="button"
            aria-label="复制问答"
            title="复制问答"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(
                  [item.question, ...item.answers].join('\n\n')
                );
                onCopy('已复制问答');
              } catch {
                onCopy('无法访问剪贴板，请选中文本手动复制。');
              }
            }}
          >
            <CopyIcon />
          </button>
          <button
            type="button"
            aria-label="编辑问答"
            title="编辑问答"
            onClick={onEdit}
          >
            <EditIcon />
          </button>
          <button
            type="button"
            aria-label="删除问答"
            title="删除问答"
            onClick={onDelete}
          >
            <DeleteIcon />
          </button>
        </div>
      </div>
      <h2>{item.question}</h2>
      <div className={styles.answers} aria-label="参考答案">
        {item.answers.length === 1 ? (
          <p>{item.answers[0]}</p>
        ) : (
          <ol>
            {item.answers.map((answer, index) => (
              <li key={index}>{answer}</li>
            ))}
          </ol>
        )}
      </div>
      {(item.source || item.tags.length > 0) && (
        <footer className={styles.metadata}>
          {item.source && <span>出处 · {item.source}</span>}
          {item.tags.length > 0 && <span>{item.tags.join(' · ')}</span>}
        </footer>
      )}
    </article>
  );
}

export function QaLibraryPage() {
  const library = useLibrary();
  const [chapterId, setChapterId] = useState('');
  const [topicId, setTopicId] = useState('');
  const [query, setQuery] = useState('');
  const [picker, setPicker] = useState<'chapter' | 'topic'>();
  const [page, setPage] = useState(1);
  const [editingQuestion, setEditingQuestion] = useState<Question>();
  const [editingCategory, setEditingCategory] = useState<Chapter | Topic>();
  const [deleting, setDeleting] = useState<Entry>();
  const [message, setMessage] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const categoryMenu = useRef<HTMLDetailsElement>(null);
  const chapter = library.chapters.find(item => item.id === chapterId);
  const topics = chapter
    ? library.topics.filter(topic => topic.chapterId === chapter.id)
    : library.topics;
  const topicsById = new Map(topics.map(topic => [topic.id, topic]));
  const topic = topicsById.get(topicId);
  const chaptersById = new Map(
    library.chapters.map(chapter => [chapter.id, chapter.name])
  );
  const words = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  const matching = library.questions.filter(item => {
    const section = topicsById.get(item.topicId);
    if (!section || (topic && topic.id !== section.id)) return false;
    const text = [
      item.question,
      ...item.answers,
      ...item.tags,
      item.source,
      section.name,
      chaptersById.get(section.chapterId),
    ]
      .join('\n')
      .toLocaleLowerCase();
    return words.every(word => text.includes(word));
  });
  const pageCount = Math.max(1, Math.ceil(matching.length / pageSize));
  const current = Math.min(page, pageCount);
  const visible = matching.slice((current - 1) * pageSize, current * pageSize);

  function showCategory(entry: Chapter | Topic) {
    if (categoryMenu.current) categoryMenu.current.open = false;
    setEditingCategory(entry);
  }

  function showPage(next: number) {
    setPage(next);
    heading.current?.scrollIntoView({ block: 'start' });
  }

  return (
    <section className={common.page} aria-label="启示录问答库">
      <div className={`${common.content} ${styles.library}`}>
        <header className={common.header}>
          <h1 ref={heading}>启示录问答库</h1>
          <div className={styles.toolbarActions}>
            <details ref={categoryMenu} className={styles.categories}>
              <summary className={common.button}>
                分类管理 <ArrowDownSmallIcon />
              </summary>
              <div className={styles.categoryMenu}>
                <button
                  type="button"
                  onClick={() =>
                    showCategory({
                      kind: 'chapter',
                      id: crypto.randomUUID(),
                      name: '',
                      description: '',
                      order: nextOrder(library.chapters),
                    })
                  }
                >
                  新增一级分类
                </button>
                <button
                  type="button"
                  disabled={!chapter}
                  onClick={() => chapter && showCategory(chapter)}
                >
                  编辑当前一级分类
                </button>
                <button
                  type="button"
                  disabled={!chapter}
                  onClick={() =>
                    chapter &&
                    showCategory({
                      kind: 'topic',
                      id: crypto.randomUUID(),
                      chapterId: chapter.id,
                      name: '',
                      description: '',
                      order: nextOrder(topics),
                    })
                  }
                >
                  新增二级分类
                </button>
                <button
                  type="button"
                  disabled={!topic}
                  onClick={() => topic && showCategory(topic)}
                >
                  编辑当前二级分类
                </button>
              </div>
            </details>
            <button
              className={common.primaryButton}
              type="button"
              disabled={!topics.length}
              onClick={() => {
                const destination = topic ?? topics[0];
                setEditingQuestion({
                  kind: 'question',
                  id: crypto.randomUUID(),
                  topicId: destination.id,
                  order: nextOrder(
                    library.questions.filter(
                      item => item.topicId === destination.id
                    )
                  ),
                  question: '',
                  answers: [''],
                  tags: [],
                  source: '',
                });
              }}
            >
              <PlusIcon />
              新增问答
            </button>
          </div>
        </header>
        <div className={styles.filters}>
          <button
            className={`${common.button} ${styles.topicFilter}`}
            type="button"
            aria-haspopup="dialog"
            aria-label={`选择一级分类：${chapter?.name ?? '全部章节'}`}
            onClick={() => setPicker('chapter')}
          >
            <span>{chapter?.name ?? '全部章节'}</span>
            <ArrowDownSmallIcon aria-hidden="true" />
          </button>
          <button
            className={`${common.button} ${styles.topicFilter}`}
            type="button"
            aria-haspopup="dialog"
            aria-label={`选择二级分类：${topic?.name ?? '全部小类'}`}
            onClick={() => setPicker('topic')}
          >
            <span>{topic?.name ?? '全部小类'}</span>
            <ArrowDownSmallIcon aria-hidden="true" />
          </button>
          {picker === 'chapter' && (
            <ChapterPicker
              chapters={library.chapters}
              selected={chapter?.id}
              onClose={() => setPicker(undefined)}
              onPick={next => {
                setChapterId(next);
                setTopicId('');
                setPage(1);
                setPicker(undefined);
              }}
            />
          )}
          {picker === 'topic' && (
            <TopicPicker
              chapters={chapter ? [chapter] : library.chapters}
              topics={topics}
              selected={topic?.id}
              onClose={() => setPicker(undefined)}
              onPick={next => {
                setTopicId(next);
                setPage(1);
                setPicker(undefined);
              }}
            />
          )}
          <label className={styles.search}>
            <SearchIcon aria-hidden="true" />
            <input
              type="search"
              aria-label="搜索问答"
              placeholder="搜索问题、答案或标签"
              value={query}
              onChange={event => {
                setQuery(event.target.value);
                setPage(1);
              }}
            />
          </label>
        </div>
        <div className={styles.resultLine}>
          <span>{matching.length} 道问答</span>
          <span role="status">{message}</span>
        </div>
        {visible.length ? (
          <div className={styles.results} aria-label="问答列表">
            {visible.map(item => {
              const section = topicsById.get(item.topicId)!;
              return (
                <QuestionCard
                  key={item.id}
                  item={item}
                  caption={`${chaptersById.get(section.chapterId)} / ${section.name}`}
                  onEdit={() => setEditingQuestion(item)}
                  onDelete={() => setDeleting(item)}
                  onCopy={setMessage}
                />
              );
            })}
          </div>
        ) : (
          <p className={styles.empty}>
            {query ? '没有找到匹配的问答。' : '这个分类还没有问答。'}
          </p>
        )}
        {pageCount > 1 && (
          <nav className={styles.pagination} aria-label="问答翻页">
            <button
              className={common.button}
              disabled={current === 1}
              type="button"
              onClick={() => showPage(current - 1)}
            >
              上一页
            </button>
            <span>
              {current} / {pageCount}
            </span>
            <button
              className={common.button}
              disabled={current === pageCount}
              type="button"
              onClick={() => showPage(current + 1)}
            >
              下一页
            </button>
          </nav>
        )}
        {editingQuestion && (
          <QuestionEditor
            library={library}
            initial={editingQuestion}
            onClose={() => setEditingQuestion(undefined)}
          />
        )}
        {editingCategory && (
          <CategoryEditor
            library={library}
            initial={editingCategory}
            onClose={() => setEditingCategory(undefined)}
            requestDelete={entry => {
              setEditingCategory(undefined);
              setDeleting(entry);
            }}
          />
        )}
        {deleting && (
          <DeleteEntry
            entry={deleting}
            onClose={() => setDeleting(undefined)}
            onConfirm={() => {
              library.remove(deleting);
              setDeleting(undefined);
            }}
          />
        )}
      </div>
    </section>
  );
}

export const Component = () => (
  <>
    <ViewTitle title="问答库" />
    <ViewIcon icon="qaLibrary" />
    <ViewBody>
      <QaLibraryPage />
    </ViewBody>
  </>
);
