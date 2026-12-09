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
        : shuffle(candidates).slice(0, Math.ceil(candidates.length / 2));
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

function shuffle<T>(items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const other = Math.floor(Math.random() * (i + 1));
    [result[i], result[other]] = [result[other], result[i]];
  }
  return result;
}
