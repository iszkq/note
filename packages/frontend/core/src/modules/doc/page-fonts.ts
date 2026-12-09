interface PageFont {
  id: string;
  label: string;
  family: string;
  file: string;
  format: 'opentype' | 'truetype';
  locals?: string[];
}

// Each XiaoZhang weight is its own menu choice rather than changing the
// formatting and semantic bold state of existing text.
export const pageFonts: readonly PageFont[] = [
  {
    id: 'hanchan-fangkai',
    label: '寒蝉活仿楷',
    family: 'Affine Page HanChan FangKai',
    file: 'HanChanFangKai.otf',
    format: 'opentype',
  },
  {
    id: 'kaiti-gb2312',
    label: '楷体 GB2312',
    family: 'Affine Page KaiTi GB2312',
    file: 'KaiTiGB2312.ttf',
    format: 'truetype',
    locals: ['KaiTi_GB2312', '楷体_GB2312'],
  },
  {
    id: 'fangsong-gb2312',
    label: '仿宋 GB2312',
    family: 'Affine Page FangSong GB2312',
    file: 'FangSongGB2312.ttf',
    format: 'truetype',
    locals: ['FangSong_GB2312', '仿宋_GB2312'],
  },
  {
    id: 'xiaozhang-light',
    label: '小张阅读体 · 细体',
    family: 'Affine Page Xiaozhang Light',
    file: 'XiaozhangReading-Light.ttf',
    format: 'truetype',
    locals: ['smartzhang light', '小张阅读体（原创店铺：做笔记的小张） Light'],
  },
  {
    id: 'xiaozhang-regular',
    label: '小张阅读体 · 常规',
    family: 'Affine Page Xiaozhang Regular',
    file: 'XiaozhangReading-Regular.ttf',
    format: 'truetype',
    locals: ['smartzhang', '小张阅读体（原创店铺：做笔记的小张）'],
  },
  {
    id: 'xiaozhang-bold',
    label: '小张阅读体 · 粗体',
    family: 'Affine Page Xiaozhang Bold',
    file: 'XiaozhangReading-Bold.ttf',
    format: 'truetype',
    locals: ['smartzhang bold', '小张阅读体（原创店铺：做笔记的小张） Bold'],
  },
];

export function getPageFont(id?: string | null) {
  return pageFonts.find(font => font.id === id);
}

export function pageFontStack(
  mode: string,
  id: string | null | undefined,
  defaultFamily: string
) {
  const font = mode === 'page' ? getPageFont(id) : undefined;
  return font
    ? `${JSON.stringify(font.family)}, ${defaultFamily}`
    : defaultFamily;
}

export function registerPageFont(
  id: string,
  assetBase: string,
  target: Document = document
) {
  const font = getPageFont(id);
  const FontFaceConstructor =
    target === document
      ? globalThis.FontFace
      : (target.defaultView as (Window & typeof globalThis) | null)?.FontFace;
  if (!font || !FontFaceConstructor || !target.fonts) return;
  // Asset URLs are trusted deployment config; saved document properties are
  // only identifiers into the fixed list above.
  for (const face of target.fonts) {
    if (face.family.replace(/^["']|["']$/g, '') !== font.family) continue;
    if (face.status !== 'error') return face;
    target.fonts.delete(face);
  }
  const files = font.locals ? ['custom/' + font.file, font.file] : [font.file];
  const sources = [
    ...(font.locals ?? []).map(name => `local(${JSON.stringify(name)})`),
    ...files.map(file => {
      const url = new URL('fonts/page-fonts/' + file, assetBase);
      return `url(${JSON.stringify(url.href)}) format(${JSON.stringify(font.format)})`;
    }),
  ];
  const face = new FontFaceConstructor(font.family, sources.join(', '), {
    display: 'swap',
  });
  target.fonts.add(face);
  return face;
}

export async function loadPageFont(id: string, assetBase: string) {
  return registerPageFont(id, assetBase)?.load();
}
