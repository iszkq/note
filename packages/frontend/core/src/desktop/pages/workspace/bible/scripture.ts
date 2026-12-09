// Scripture and Chinese book aliases adapted from the supplied bible-tool 1.1.2.
// Bible1.csv SHA-256 3412db04464313d9a60495f4b4f665dcbdb83cab2dca7c31947e73b065095664.
import data from './scripture.json';

export const books = data.books;
const aliases = [
  '创,創',
  '出',
  '利',
  '民',
  '申',
  '书,書',
  '士',
  '得',
  '撒上',
  '撒下',
  '王上',
  '王下',
  '代上',
  '代下',
  '拉',
  '尼',
  '斯',
  '伯',
  '诗,詩',
  '箴',
  '传,傳',
  '歌',
  '赛,賽',
  '耶',
  '哀',
  '结,結',
  '但',
  '何',
  '珥',
  '摩',
  '俄',
  '拿',
  '弥,彌',
  '鸿,鴻',
  '哈',
  '番',
  '该,該',
  '亚,亞',
  '玛,瑪',
  '太',
  '可',
  '路',
  '约,約',
  '徒',
  '罗,羅',
  '林前',
  '林后,林後',
  '加',
  '弗',
  '腓',
  '西',
  '帖前',
  '帖后,帖後',
  '提前',
  '提后,提後',
  '多',
  '门,門',
  '来,來',
  '雅',
  '彼前',
  '彼后,彼後',
  '约一,約一,约壹,約壹',
  '约二,約二,约贰,約貳',
  '约三,約三,约叁,約參',
  '犹,猶',
  '启,啟,默',
];

export interface Passage {
  book: number;
  chapter: number;
  verse?: number;
  end?: number;
}

export interface Verse {
  book: number;
  chapter: number;
  verse: number;
  text: string;
}

export const verseKey = (verse: Verse) =>
  `${verse.book}:${verse.chapter}:${verse.verse}`;

export const verses: Verse[] = books.flatMap(book =>
  book.chapters.flatMap((chapter, chapterIndex) =>
    chapter.map((text, verseIndex) => ({
      book: book.id,
      chapter: chapterIndex + 1,
      verse: verseIndex + 1,
      text,
    }))
  )
);

export const versesByKey = new Map(
  verses.map(verse => [verseKey(verse), verse])
);

export function chapterVerses(passage: Passage): Verse[] {
  return books[passage.book - 1].chapters[passage.chapter - 1].map(
    (text, index) => ({ ...passage, verse: index + 1, text })
  );
}

export function adjacentChapter(
  passage: Passage,
  direction: -1 | 1
): Passage | null {
  const book = books[passage.book - 1];
  const chapter = passage.chapter + direction;
  if (chapter >= 1 && chapter <= book.chapters.length) {
    return { book: passage.book, chapter };
  }
  const nextBook = books[passage.book - 1 + direction];
  return nextBook
    ? {
        book: nextBook.id,
        chapter: direction === 1 ? 1 : nextBook.chapters.length,
      }
    : null;
}

export function parseReference(
  input: string
): Passage | { error: string } | null {
  const value = input
    .trim()
    .replace(/：/g, ':')
    .replace(/[–—]/g, '-')
    .replace(/\s/g, '');
  for (const book of books) {
    const names = [book.name, ...aliases[book.id - 1].split(',')];
    for (const name of names) {
      if (!value.startsWith(name)) continue;
      const match =
        /^(\d+)(?:(?:章|:)(\d+)(?:节)?(?:-(\d+)(?:节)?)?|章)?$/.exec(
          value.slice(name.length)
        );
      if (!match) continue;
      const chapter = Number(match[1]);
      const verse = match[2] ? Number(match[2]) : undefined;
      const end = match[3] ? Number(match[3]) : verse;
      if (
        chapter < 1 ||
        chapter > book.chapters.length ||
        (verse !== undefined &&
          (verse < 1 ||
            end! < verse ||
            end! > book.chapters[chapter - 1].length))
      ) {
        return { error: '经文位置超出范围，请检查章数和节数。' };
      }
      return { book: book.id, chapter, verse, end };
    }
  }
  return null;
}

export function searchVerses(query: string, testament = 'all', book = 'all') {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return verses.filter(
    verse =>
      (testament === 'all' || books[verse.book - 1].testament === testament) &&
      (book === 'all' || verse.book === Number(book)) &&
      words.every(word => verse.text.toLocaleLowerCase().includes(word))
  );
}

export function formatVerses(selection: Verse[]) {
  return [...selection]
    .sort(
      (a, b) => a.book - b.book || a.chapter - b.chapter || a.verse - b.verse
    )
    .map(
      verse =>
        `【${aliases[verse.book - 1].split(',')[0]}${verse.chapter}:${verse.verse}】${verse.text}`
    )
    .join('\n');
}

export interface Preferences {
  book: number;
  chapter: number;
  fontSize: number;
  showNumbers: boolean;
  verseLines: boolean;
}

export const preferencesKey = 'affine.bible.preferences.v1';

export function readPreferences(): Preferences {
  const defaults = {
    book: 1,
    chapter: 1,
    fontSize: 20,
    showNumbers: true,
    verseLines: true,
  };
  try {
    const saved = JSON.parse(localStorage.getItem(preferencesKey) ?? 'null');
    if (!saved || typeof saved !== 'object') return defaults;
    const book =
      Number.isInteger(saved.book) && books[saved.book - 1] ? saved.book : 1;
    return {
      book,
      chapter:
        Number.isInteger(saved.chapter) &&
        books[book - 1].chapters[saved.chapter - 1]
          ? saved.chapter
          : 1,
      fontSize: Number.isInteger(saved.fontSize)
        ? Math.min(36, Math.max(16, saved.fontSize))
        : defaults.fontSize,
      showNumbers:
        typeof saved.showNumbers === 'boolean'
          ? saved.showNumbers
          : defaults.showNumbers,
      verseLines:
        typeof saved.verseLines === 'boolean'
          ? saved.verseLines
          : defaults.verseLines,
    };
  } catch {
    return defaults;
  }
}
