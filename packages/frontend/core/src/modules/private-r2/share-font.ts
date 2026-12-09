import { baseTheme } from '@toeverything/theme';

import { getPageFont, loadPageFont, pageFontStack } from '../doc/page-fonts';

export type SharedFont = {
  page?: string;
  family: 'Sans' | 'Serif' | 'Mono' | 'Custom';
  custom?: string;
  size?: number;
};

export function sharePageWidth(value: unknown, fullWidthLayout: boolean) {
  const explicit =
    value === 'fullWidth' || value === 'standard' ? value : undefined;
  return {
    pageWidth: explicit ?? (fullWidthLayout ? 'fullWidth' : 'standard'),
    inheritWidth: explicit === undefined,
  } as const;
}

const safeCustom = (value: unknown) =>
  typeof value === 'string' && /^[\p{L}\p{N} _-]{1,100}$/u.test(value.trim())
    ? value.trim()
    : undefined;

// Never take an asset URL from a share payload. Only the deployment's own
// public path (including a configured static CDN) may load catalog fonts.
export function sharedPageFontBase() {
  if (typeof location === 'undefined') return;
  try {
    const base = new URL(
      typeof environment === 'undefined' ? '/' : environment.publicPath || '/',
      location.href
    );
    if (/^https?:$/u.test(base.protocol) && !base.username && !base.password) {
      return base;
    }
  } catch {
    // Bad public-path configuration shouldn't prevent reading shared content.
  }
}

export function warmSharedPageFont(id?: string) {
  if (!getPageFont(id) || !id) return;
  const base = sharedPageFontBase();
  if (base) void loadPageFont(id, base.href).catch(() => {});
}

export function shareFont(
  page: unknown,
  settings?: {
    fontFamily?: string;
    customFontFamily?: string;
    fontSize?: number;
  }
): SharedFont {
  const family = settings?.fontFamily;
  const font = getPageFont(typeof page === 'string' ? page : undefined);
  const custom =
    family === 'Custom' ? safeCustom(settings?.customFontFamily) : undefined;
  const size = settings?.fontSize;
  return {
    ...(typeof size === 'number' &&
    Number.isFinite(size) &&
    size >= 12 &&
    size <= 24
      ? { size }
      : {}),
    family:
      family === 'Serif' || family === 'Mono' || family === 'Custom'
        ? family
        : 'Sans',
    ...(font ? { page: font.id } : {}),
    ...(custom ? { custom } : {}),
  };
}

export function sharedFontStyles(input?: SharedFont) {
  const font = shareFont(input?.page, {
    fontFamily: input?.family,
    customFontFamily: input?.custom,
    fontSize: input?.size,
  });
  const fallback =
    font.family === 'Serif'
      ? baseTheme.fontSerifFamily
      : font.family === 'Mono'
        ? baseTheme.fontMonoFamily
        : font.custom
          ? JSON.stringify(font.custom) + ', ' + baseTheme.fontSansFamily
          : baseTheme.fontSansFamily;
  return {
    page: font.page,
    size: font.size ?? 16,
    family: pageFontStack('page', font.page, fallback),
  };
}
