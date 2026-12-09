import { afterEach, expect, test, vi } from 'vitest';

import {
  getPageFont,
  loadPageFont,
  pageFonts,
  pageFontStack,
  registerPageFont,
} from './page-fonts';

afterEach(() => {
  vi.unstubAllGlobals();
});

test('loads a stored page font on open and retries a failed face', async () => {
  class TestFontFace {
    status = 'unloaded';
    constructor(readonly family: string) {}
    async load() {
      this.status = 'loaded';
      return this;
    }
  }
  const fonts = new Set<TestFontFace>();
  vi.stubGlobal('FontFace', TestFontFace);
  vi.stubGlobal('document', { fonts });
  const base = 'https://notes.example.test/';

  const failed = new TestFontFace('Affine Page HanChan FangKai');
  failed.status = 'error';
  fonts.add(failed);
  const loaded = await loadPageFont('hanchan-fangkai', base);
  expect(loaded?.status).toBe('loaded');
  expect(fonts.has(failed)).toBe(false);
  expect(await loadPageFont('hanchan-fangkai', base)).toBe(loaded);
  expect(await loadPageFont('default', base)).toBeUndefined();
  expect(fonts.size).toBe(1);
});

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

test('reuses the registered face and supports both provisioned and legacy asset paths', () => {
  class TestFontFace {
    constructor(
      readonly family: string,
      readonly source: string
    ) {}
  }
  const fonts = new Set<TestFontFace>();
  vi.stubGlobal('FontFace', TestFontFace);
  vi.stubGlobal('document', { fonts });
  const base = 'https://notes.example.test/assets/';

  const custom = registerPageFont('fangsong-gb2312', base);
  expect(registerPageFont('fangsong-gb2312', base)).toBe(custom);
  expect([...fonts][0].source).toContain(
    'https://notes.example.test/assets/fonts/page-fonts/custom/FangSongGB2312.ttf'
  );
  expect([...fonts][0].source).toContain(
    '/fonts/page-fonts/FangSongGB2312.ttf'
  );
  registerPageFont('hanchan-fangkai', base);
  expect([...fonts][1].source).toContain(
    '/fonts/page-fonts/HanChanFangKai.otf'
  );
  expect([...fonts][1].source).not.toContain('/custom/');
  expect(registerPageFont('unknown', base)).toBeUndefined();
  expect(fonts.size).toBe(2);
});
