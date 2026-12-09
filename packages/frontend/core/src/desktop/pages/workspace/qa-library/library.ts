import { WorkspaceDBService } from '@affine/core/modules/db';
import { LiveData, useLiveData, useService } from '@toeverything/infra';
import { useMemo } from 'react';

import seed from './questions.json';

type BaseEntry = { id: string; order: number };
export type Chapter = BaseEntry & {
  kind: 'chapter';
  name: string;
  description: string;
};
export type Topic = BaseEntry & {
  kind: 'topic';
  chapterId: string;
  name: string;
  description: string;
};
export type Question = BaseEntry & {
  kind: 'question';
  topicId: string;
  question: string;
  answers: string[];
  tags: string[];
  source: string;
};
export type Entry = Chapter | Topic | Question;
const prefix = 'study-qa:';

// Seed entries keep their original order from Mini-Notes. Workspace edits use
// separate records so browsers can merge changes to different questions.
const initial = new Map<string, Entry>();
seed.forEach((chapter, order) => {
  const id = `chapter:${order}`;
  initial.set(id, {
    kind: 'chapter',
    id,
    order,
    name: chapter.name,
    description: chapter.description,
  });
  chapter.categories.forEach((topic, order) => {
    const topicId = `topic:${id}:${order}`;
    initial.set(topicId, {
      kind: 'topic',
      id: topicId,
      chapterId: id,
      order,
      name: topic.name,
      description: topic.description,
    });
    topic.items.forEach((question, order) => {
      const id = `question:${topicId}:${order}`;
      initial.set(id, { kind: 'question', id, topicId, order, ...question });
    });
  });
});

export function nextOrder(entries: BaseEntry[]) {
  return Math.max(-1, ...entries.map(entry => entry.order)) + 1;
}

export function useLibrary() {
  const service = useService(WorkspaceDBService);
  const db$ = useMemo(() => service.userdataDB$, [service]);
  const rows = useLiveData(
    useMemo(
      () => db$.map(db => LiveData.from(db.settings.find$(), [])).flat(),
      [db$]
    )
  );
  const entries = useMemo(() => {
    const merged = new Map(initial);
    for (const { key, value } of rows) {
      if (!key.startsWith(prefix)) continue;
      const id = key.slice(prefix.length);
      const override = value as { entry: Entry | null };
      if (override.entry === null) merged.delete(id);
      else if (override.entry?.id === id) merged.set(id, override.entry);
    }
    return [...merged.values()].sort((a, b) => a.order - b.order);
  }, [rows]);
  const chapters = entries.filter(entry => entry.kind === 'chapter');
  const allTopics = entries.filter(entry => entry.kind === 'topic');
  const allQuestions = entries.filter(entry => entry.kind === 'question');
  const topics = chapters.flatMap(chapter =>
    allTopics.filter(topic => topic.chapterId === chapter.id)
  );
  const questions = topics.flatMap(topic =>
    allQuestions.filter(question => question.topicId === topic.id)
  );
  return {
    chapters,
    topics,
    questions,
    save: (entry: Entry) =>
      db$.value.settings.create({ key: prefix + entry.id, value: { entry } }),
    remove: (entry: Entry) =>
      db$.value.settings.create({
        key: prefix + entry.id,
        value: { entry: null },
      }),
  };
}

export type Library = ReturnType<typeof useLibrary>;
