import { books } from '../bible/scripture';

const revelation = books[books.length - 1];
export const difficultyOptions = [
  { seconds: 25, label: '简单' },
  { seconds: 17, label: '一般' },
  { seconds: 10, label: '高手' },
] as const;
export type Difficulty = (typeof difficultyOptions)[number]['seconds'];
export type Challenge = { count: number; difficulty: Difficulty; seed: number };
export const defaultCount = 100;
export const maxCount = 500;

export function splitVerse(text: string) {
  // Keep closing punctuation with the clause before it.
  const clauses =
    text
      .trim()
      .match(
        /[^，。；！？：,.!?;:]+[，。；！？：,.!?;:]*[”’」』）)】》〉"]*|[，。；！？：,.!?;:]+[”’」』）)】》〉"]*/gu
      ) ?? [];
  const chars = Array.from(text.trim());
  const count = chars.length < 22 ? 4 : 6;
  const size = Math.max(1, Math.floor(chars.length / count));
  const fragments =
    clauses.length > 1
      ? clauses
      : Array.from({ length: count }, (_, index) =>
          chars
            .slice(
              index * size,
              index === count - 1 ? undefined : (index + 1) * size
            )
            .join('')
        );
  const parts: string[] = [];
  let prefix = '';
  // Fixed-width fallback chunks can also end up containing only punctuation.
  for (const fragment of fragments) {
    const part = fragment.trim();
    if (!part) continue;
    if (/[\p{L}\p{N}]/u.test(part)) {
      parts.push(prefix + part);
      prefix = '';
    } else if (parts.length) {
      parts[parts.length - 1] += part;
    } else {
      prefix += part;
    }
  }
  return parts;
}

const verses = revelation.chapters
  .flatMap((chapter, c) =>
    chapter.map((text, v) => ({
      reference: `${c + 1}:${v + 1}`,
      text: text.trim(),
      parts: splitVerse(text),
    }))
  )
  .filter(verse => new Set(verse.parts).size > 1);

export function createRound(seed: number, index: number) {
  let state = (seed + (index + 1) * 7919) >>> 0;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  const verse = verses[Math.floor(next() * verses.length)];
  const tokens = verse.parts.map((_, i) => i);
  for (let i = tokens.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [tokens[i], tokens[j]] = [tokens[j], tokens[i]];
  }
  if (tokens.every((token, i) => verse.parts[token] === verse.parts[i])) {
    const swap = tokens.findIndex(
      token => verse.parts[token] !== verse.parts[0]
    );
    [tokens[0], tokens[swap]] = [tokens[swap], tokens[0]];
  }
  return { ...verse, tokens };
}

export function readChallenge(params: URLSearchParams): Challenge | undefined {
  const count = Number(params.get('count'));
  const seed = Number(params.get('seed'));
  const difficulty = difficultyOptions.find(
    option => option.seconds === Number(params.get('difficulty'))
  )?.seconds;
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > maxCount ||
    !params.has('seed') ||
    !Number.isInteger(seed) ||
    seed < 0 ||
    seed > 0xffffffff ||
    difficulty === undefined
  )
    return;
  return { count, difficulty, seed };
}

export function newSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}
