import hanChanShards from './hanchan-webfont.json';

// Filled by Rspack from the actual public assets in this build.
declare const __AFFINE_PAGE_FONT_FILES__: readonly string[] | undefined;
const builtFiles =
  typeof __AFFINE_PAGE_FONT_FILES__ === 'undefined'
    ? undefined
    : new Set(__AFFINE_PAGE_FONT_FILES__);

interface PageFont {
  id: string;
  label: string;
  family: string;
  file: string;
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
  },
  {
    id: 'kaiti-gb2312',
    label: '楷体 GB2312',
    family: 'Affine Page KaiTi GB2312',
    file: 'KaiTiGB2312.ttf',
    locals: ['KaiTi_GB2312', '楷体_GB2312'],
  },
  {
    id: 'fangsong-gb2312',
    label: '仿宋 GB2312',
    family: 'Affine Page FangSong GB2312',
    file: 'FangSongGB2312.ttf',
    locals: ['FangSong_GB2312', '仿宋_GB2312'],
  },
  {
    id: 'xiaozhang-light',
    label: '小张阅读体 · 细体',
    family: 'Affine Page Xiaozhang Light',
    file: 'XiaozhangReading-Light.ttf',
    locals: ['smartzhang light', '小张阅读体（原创店铺：做笔记的小张） Light'],
  },
  {
    id: 'xiaozhang-regular',
    label: '小张阅读体 · 常规',
    family: 'Affine Page Xiaozhang Regular',
    file: 'XiaozhangReading-Regular.ttf',
    locals: ['smartzhang', '小张阅读体（原创店铺：做笔记的小张）'],
  },
  {
    id: 'xiaozhang-bold',
    label: '小张阅读体 · 粗体',
    family: 'Affine Page Xiaozhang Bold',
    file: 'XiaozhangReading-Bold.ttf',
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

type RegisteredFont = {
  assetBase: string;
  faces: FontFace[];
  pending?: Promise<FontFace>;
  failedAt?: number;
};

const registered = new WeakMap<Document, Map<string, RegisteredFont>>();
const failureCooldown = 30_000;

function source(file: string, assetBase: string) {
  const url = new URL('fonts/page-fonts/' + file, assetBase);
  const format = file.endsWith('.woff2')
    ? 'woff2'
    : file.endsWith('.otf')
      ? 'opentype'
      : 'truetype';
  return `url(${JSON.stringify(url.href)}) format(${JSON.stringify(format)})`;
}

function fontSources(font: PageFont, assetBase: string) {
  const files = [
    'custom/' + font.file.replace(/\.ttf$/u, '.woff2'),
    'custom/' + font.file,
    font.file,
  ];
  return [
    ...(font.locals ?? []).map(name => `local(${JSON.stringify(name)})`),
    ...(builtFiles
      ? files.filter(file => builtFiles.has(file))
      : files.slice(1)
    ).map(file => source(file, assetBase)),
  ].join(', ');
}

function faceDefinitions(font: PageFont, assetBase: string) {
  if (font.id === 'hanchan-fangkai') {
    return hanChanShards.map(({ file, range }) => ({
      src: source(file, assetBase),
      range,
    }));
  }
  const src = fontSources(font, assetBase);
  return src ? [{ src, range: undefined }] : [];
}

// Used by the isolated share iframe so its browser can discover fonts while
// parsing the document rather than waiting for its load event.
export function pageFontFaceCss(id: string, assetBase: string) {
  const font = getPageFont(id);
  if (!font) return '';
  return faceDefinitions(font, assetBase)
    .map(
      ({ src, range }) =>
        `@font-face{font-family:${JSON.stringify(font.family)};src:${src};font-display:swap;${range ? `unicode-range:${range};` : ''}}`
    )
    .join('\n');
}

function register(id: string, assetBase: string, target: Document) {
  const font = getPageFont(id);
  const FontFaceConstructor =
    (target.defaultView as (Window & typeof globalThis) | null)?.FontFace ??
    globalThis.FontFace;
  if (!font || !FontFaceConstructor || !target.fonts) return;
  // Asset URLs are trusted deployment config; saved document properties are
  // only identifiers into the fixed list above.
  let entries = registered.get(target);
  if (!entries) {
    entries = new Map();
    registered.set(target, entries);
  }
  const existing = entries.get(id);
  if (existing) {
    if (existing.assetBase === assetBase) {
      if (existing.faces[0].status !== 'error') return existing;
      existing.failedAt ??= Date.now();
      if (Date.now() - existing.failedAt < failureCooldown) return existing;
    }
    existing.faces.forEach(face => target.fonts.delete(face));
  }
  const faces = faceDefinitions(font, assetBase).map(
    ({ src, range }) =>
      new FontFaceConstructor(font.family, src, {
        display: 'swap',
        ...(range && { unicodeRange: range }),
      })
  );
  if (!faces.length) return;
  faces.forEach(face => target.fonts.add(face));
  const entry = { assetBase, faces };
  entries.set(id, entry);
  return entry;
}

export async function loadPageFont(id: string, assetBase: string) {
  if (typeof document === 'undefined') return;
  const entry = register(id, assetBase, document);
  if (!entry) return;
  const firstFace = entry.faces[0];
  if (firstFace.status === 'loaded') return firstFace;
  // Only warm the common shard. When the text renders, the browser requests
  // any other shards it actually needs using their unicode-range descriptors.
  entry.pending ??= firstFace.load().catch(error => {
    entry.failedAt = Date.now();
    throw error;
  });
  return entry.pending;
}
