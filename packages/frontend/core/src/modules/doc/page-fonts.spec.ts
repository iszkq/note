import { afterEach, expect, test, vi } from 'vitest';

import {
  getPageFont,
  loadPageFont,
  pageFontFaceCss,
  pageFonts,
  pageFontStack,
} from './page-fonts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test('loads only the common shard and deduplicates concurrent requests', async () => {
  const load = vi.fn(async (face: TestFontFace) => {
    face.status = 'loaded';
    return face;
  });
  class TestFontFace {
    status = 'unloaded';
    constructor(readonly family: string) {}
    load() {
      return load(this);
    }
  }
  const fonts = new Set<TestFontFace>();
  vi.stubGlobal('FontFace', TestFontFace);
  vi.stubGlobal('document', { fonts });
  const base = 'https://notes.example.test/';

  const [loaded, other] = await Promise.all([
    loadPageFont('hanchan-fangkai', base),
    loadPageFont('hanchan-fangkai', base),
  ]);
  expect(loaded?.status).toBe('loaded');
  expect(other).toBe(loaded);
  expect(await loadPageFont('hanchan-fangkai', base)).toBe(loaded);
  expect(await loadPageFont('default', base)).toBeUndefined();
  expect(fonts.size).toBeGreaterThan(1);
  expect(load).toHaveBeenCalledTimes(1);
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

test('supports both provisioned and legacy asset paths in unconfigured builds', () => {
  const base = 'https://notes.example.test/assets/';
  const css = pageFontFaceCss('fangsong-gb2312', base);
  expect(css).toContain('local("FangSong_GB2312")');
  expect(css).toContain(
    'https://notes.example.test/assets/fonts/page-fonts/custom/FangSongGB2312.ttf'
  );
  expect(css).toContain('/fonts/page-fonts/FangSongGB2312.ttf');
  const hanChan = pageFontFaceCss('hanchan-fangkai', base);
  expect(hanChan).toContain('/fonts/page-fonts/HanChanWeb-v1-common.woff2');
  expect(hanChan).toContain('unicode-range:U+');
  expect(hanChan).not.toContain('.otf');
  expect(pageFontFaceCss('unknown', base)).toBe('');
});

test('does not repeatedly request a failed font while a document remains open', async () => {
  vi.useFakeTimers();
  const request = vi.fn();
  class TestFontFace {
    status = 'unloaded';
    async load() {
      request();
      this.status = 'error';
      throw new Error('unavailable');
    }
  }
  const fonts = new Set<TestFontFace>();
  vi.stubGlobal('FontFace', TestFontFace);
  vi.stubGlobal('document', { fonts });
  const load = () =>
    loadPageFont('fangsong-gb2312', 'https://notes.example.test/');
  await expect(load()).rejects.toThrow('unavailable');
  await expect(load()).rejects.toThrow('unavailable');
  expect(request).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(30_001);
  await expect(load()).rejects.toThrow('unavailable');
  expect(request).toHaveBeenCalledTimes(2);
  expect(fonts.size).toBe(1);
});
