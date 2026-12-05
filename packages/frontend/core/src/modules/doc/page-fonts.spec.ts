import { expect, test } from 'vitest';

import { getPageFont, pageFonts, pageFontStack } from './page-fonts';

test('addresses exactly six distinct page fonts, including all three weights', () => {
  expect(pageFonts).toHaveLength(6);
  expect(new Set(pageFonts.map(font => font.family)).size).toBe(6);
  expect(
    pageFonts.filter(font => font.id.startsWith('xiaozhang-'))
  ).toHaveLength(3);
});

test('defaults, unknown values and canvas mode retain the original font stack', () => {
  for (const id of [undefined, 'default', 'not-a-font']) {
    expect(pageFontStack('page', id, 'the existing setting')).toBe(
      'the existing setting'
    );
  }
  expect(pageFontStack('edgeless', 'xiaozhang-bold', 'actual stack')).toBe(
    'actual stack'
  );
  expect(pageFontStack('page', 'fangsong-gb2312', 'actual stack')).toBe(
    '"Affine Page FangSong GB2312", actual stack'
  );
  expect(getPageFont('url(https://example.test/font)')).toBeUndefined();
});
