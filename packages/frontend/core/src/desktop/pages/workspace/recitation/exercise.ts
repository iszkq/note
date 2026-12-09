import { books, chapterVerses, type Verse } from '../bible/scripture';

export type WritingMode = 'cloze' | 'recite';
export type WritingVerse = {
  verse: Verse;
  chunks: Array<{ text: string; blank: boolean }>;
};

const book = books[books.length - 1];
export const chapterCount = book.chapters.length;
const punctuation = /([，。；！？：、,.!?;:]+)/u;
const excerpt = /([（(][^（）()]*[）)])/u;
const containsText = /[\p{L}\p{N}]/u;

export function shuffled<T>(items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const other = Math.floor(Math.random() * (i + 1));
    [result[i], result[other]] = [result[other], result[i]];
  }
  return result;
}

export function makeExercise(
  chapter: number,
  mode: WritingMode
): WritingVerse[] {
  return chapterVerses({ book: book.id, chapter }).map(verse => {
    const chunks = verse.text
      .trim()
      .split(excerpt)
      .flatMap((part, index) =>
        index % 2
          ? [{ text: part, blank: false, candidate: false }]
          : part
              .split(punctuation)
              .filter(Boolean)
              .map(text => ({
                text,
                blank: false,
                candidate: containsText.test(text),
              }))
      );
    const candidates = chunks.filter(chunk => chunk.candidate);
    const blanks =
      mode === 'recite'
        ? candidates
        : shuffled(candidates).slice(0, Math.ceil(candidates.length / 2));
    blanks.forEach(chunk => {
      chunk.blank = true;
    });
    return { verse, chunks };
  });
}

export function isCorrect(answer: string, expected: string) {
  const normalize = (value: string) =>
    value.normalize('NFC').replace(/\s/gu, '');
  return normalize(answer) === normalize(expected);
}

export function blankKey(verse: Verse, chunk: number) {
  return `${verse.verse}:${chunk}`;
}

function splitVerse(text: string): string[] {
  const parts = text.trim().split(punctuation);
  const clauses = parts.flatMap((part, index) => {
    if (index % 2) return [];
    return (part + (parts[index + 1] ?? '')).trim() || [];
  });
  if (clauses.length > 1) return clauses;
  const characters = Array.from(text.trim());
  const size = Math.max(1, Math.ceil(characters.length / 4));
  const segments: string[] = [];
  for (let i = 0; i < characters.length; i += size) {
    segments.push(characters.slice(i, i + size).join(''));
  }
  return segments;
}

export const puzzleVerses = book.chapters
  .flatMap((chapter, index) =>
    chapter.map((text, verseIndex) => ({
      reference: `${index + 1}:${verseIndex + 1}`,
      text: text.trim(),
      parts: splitVerse(text),
    }))
  )
  .filter(verse => verse.parts.length > 1 && new Set(verse.parts).size > 1);

export type PuzzleVerse = (typeof puzzleVerses)[number];

export function shuffleParts(parts: readonly string[]) {
  const order = shuffled(parts.map((_, index) => index));
  if (order.every((index, position) => parts[index] === parts[position])) {
    const different = order.findIndex(
      index => parts[index] !== parts[order[0]]
    );
    if (different > 0)
      [order[0], order[different]] = [order[different], order[0]];
  }
  return order;
}
