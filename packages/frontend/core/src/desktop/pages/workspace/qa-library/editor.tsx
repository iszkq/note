import { PlusIcon } from '@blocksuite/icons/rc';
import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';

import * as common from '../recitation/recitation.css';
import {
  type Chapter,
  type Entry,
  type Library,
  nextOrder,
  type Question,
  type Topic,
} from './library';
import * as styles from './qa-library.css';

export function LibraryDialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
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

export function QuestionEditor({
  library,
  initial,
  onClose,
}: {
  library: Library;
  initial: Question;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [tags, setTags] = useState(initial.tags.join('，'));
  const [error, setError] = useState('');
  const editing = library.questions.some(
    question => question.id === initial.id
  );
  function save(event: FormEvent) {
    event.preventDefault();
    const answers = draft.answers.map(answer => answer.trim()).filter(Boolean);
    if (!draft.question.trim() || !answers.length) {
      setError('请填写问题和至少一个答案。');
      return;
    }
    library.save({
      ...draft,
      order:
        draft.topicId === initial.topicId
          ? draft.order
          : nextOrder(
              library.questions.filter(
                question => question.topicId === draft.topicId
              )
            ),
      question: draft.question.trim(),
      answers,
      tags: [
        ...new Set(
          tags
            .split(/[，,]/)
            .map(tag => tag.trim())
            .filter(Boolean)
        ),
      ],
      source: draft.source.trim(),
    });
    onClose();
  }

  return (
    <LibraryDialog title={editing ? '编辑问答' : '新增问答'} onClose={onClose}>
      <form className={styles.form} onSubmit={save}>
        <label>
          分类
          <select
            required
            value={draft.topicId}
            onChange={event =>
              setDraft({ ...draft, topicId: event.target.value })
            }
          >
            {library.chapters.map(chapter => (
              <optgroup key={chapter.id} label={chapter.name}>
                {library.topics
                  .filter(topic => topic.chapterId === chapter.id)
                  .map(topic => (
                    <option key={topic.id} value={topic.id}>
                      {topic.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
        <label>
          问题
          <textarea
            required
            rows={2}
            value={draft.question}
            onChange={event =>
              setDraft({ ...draft, question: event.target.value })
            }
          />
        </label>
        {draft.answers.map((answer, index) => (
          <div className={styles.answerField} key={index}>
            <label>
              答案 {index + 1}
              <textarea
                rows={3}
                value={answer}
                onChange={event =>
                  setDraft({
                    ...draft,
                    answers: draft.answers.map((value, i) =>
                      i === index ? event.target.value : value
                    ),
                  })
                }
              />
            </label>
            {draft.answers.length > 1 && (
              <button
                className={common.button}
                type="button"
                onClick={() =>
                  setDraft({
                    ...draft,
                    answers: draft.answers.filter((_, i) => i !== index),
                  })
                }
              >
                移除
              </button>
            )}
          </div>
        ))}
        <div>
          <button
            className={common.button}
            type="button"
            onClick={() =>
              setDraft({ ...draft, answers: [...draft.answers, ''] })
            }
          >
            <PlusIcon /> 添加答案
          </button>
        </div>
        <label>
          标签
          <input
            placeholder="用逗号分隔"
            value={tags}
            onChange={event => setTags(event.target.value)}
          />
        </label>
        <label>
          出处
          <input
            value={draft.source}
            onChange={event =>
              setDraft({ ...draft, source: event.target.value })
            }
          />
        </label>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <footer className={styles.dialogActions}>
          <button className={common.primaryButton}>保存问答</button>
        </footer>
      </form>
    </LibraryDialog>
  );
}

export function DeleteEntry({
  entry,
  onClose,
  onConfirm,
}: {
  entry: Entry;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <LibraryDialog
      title={entry.kind === 'question' ? '删除问答' : '删除分类'}
      onClose={onClose}
    >
      <p className={styles.deleteDescription}>
        确定删除「{entry.kind === 'question' ? entry.question : entry.name}」？
      </p>
      {entry.kind !== 'question' && (
        <p className={styles.deleteDescription}>
          该分类下的问答也会从列表移除。
        </p>
      )}
      <footer className={styles.dialogActions}>
        <button type="button" className={common.button} onClick={onClose}>
          取消
        </button>
        <button
          type="button"
          className={styles.deleteButton}
          onClick={onConfirm}
        >
          删除
        </button>
      </footer>
    </LibraryDialog>
  );
}

export function CategoryEditor({
  library,
  initial,
  onClose,
  requestDelete,
}: {
  library: Library;
  initial: Chapter | Topic;
  onClose: () => void;
  requestDelete: (entry: Entry) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const editing = [...library.chapters, ...library.topics].some(
    category => category.id === initial.id
  );
  const label = draft.kind === 'chapter' ? '一级分类' : '二级分类';
  return (
    <LibraryDialog
      title={`${editing ? '编辑' : '新增'}${label}`}
      onClose={onClose}
    >
      <form
        className={styles.form}
        onSubmit={event => {
          event.preventDefault();
          if (!draft.name.trim()) return;
          library.save({
            ...draft,
            name: draft.name.trim(),
            description: draft.description.trim(),
          });
          onClose();
        }}
      >
        {draft.kind === 'topic' && (
          <label>
            上级分类
            <select
              value={draft.chapterId}
              onChange={event =>
                setDraft({ ...draft, chapterId: event.target.value })
              }
            >
              {library.chapters.map(chapter => (
                <option key={chapter.id} value={chapter.id}>
                  {chapter.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          名称
          <input
            required
            value={draft.name}
            onChange={event => setDraft({ ...draft, name: event.target.value })}
          />
        </label>
        <label>
          说明
          <textarea
            rows={2}
            value={draft.description}
            onChange={event =>
              setDraft({ ...draft, description: event.target.value })
            }
          />
        </label>
        <label>
          排序
          <input
            type="number"
            min={1}
            required
            value={draft.order + 1}
            onChange={event =>
              setDraft({ ...draft, order: Number(event.target.value) - 1 })
            }
          />
        </label>
        <footer className={styles.dialogActions}>
          {editing && (
            <button
              className={common.button}
              type="button"
              onClick={() => requestDelete(initial)}
            >
              删除分类
            </button>
          )}
          <button className={common.primaryButton}>保存分类</button>
        </footer>
      </form>
    </LibraryDialog>
  );
}
