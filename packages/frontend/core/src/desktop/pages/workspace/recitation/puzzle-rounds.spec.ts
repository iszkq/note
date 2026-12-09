import { describe, expect, it } from 'vitest';

import { books } from '../bible/scripture';
import { splitVerse } from './puzzle-rounds';

describe('puzzle verse splitting', () => {
  it('keeps Revelation 4:11 closing quotes with the final clause', () => {
    const text = books[books.length - 1].chapters[3][10].trim();
    const parts = splitVerse(text);
    expect(parts).toHaveLength(5);
    expect(parts[parts.length - 1]).toBe('并且万物是因你的旨意被创造而有的。”');
    expect(parts.join('')).toBe(text);
  });

  it.each([
    [
      '他说：“来！”众人回答：“阿们。”',
      ['他说：', '“来！”', '众人回答：', '“阿们。”'],
    ],
    ['“甲乙。”', ['“甲', '乙。”']],
    ['甲。』】', ['甲。』】']],
    ['，甲，乙。', ['，甲，', '乙。']],
    ['甲。   ”', ['甲。”']],
    ['。”', []],
  ])('keeps punctuation attached in %s', (text, expected) => {
    expect(splitVerse(text)).toEqual(expected);
  });

  it('preserves every verse and has no punctuation-only tokens in the whole book', () => {
    for (const chapter of books[books.length - 1].chapters) {
      for (const text of chapter) {
        const parts = splitVerse(text);
        expect(parts.length).toBeGreaterThan(1);
        expect(parts.every(part => /[\p{L}\p{N}]/u.test(part))).toBe(true);
        expect(parts.join('').replace(/\s/gu, '')).toBe(
          text.replace(/\s/gu, '')
        );
        expect(
          parts.slice(1).some(part => /^[”’」』）)】》〉]/u.test(part))
        ).toBe(false);
      }
    }
  });
});
