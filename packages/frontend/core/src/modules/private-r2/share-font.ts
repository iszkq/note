import { baseTheme } from '@toeverything/theme';

import { getPageFont, pageFontStack } from '../doc/page-fonts';

export type SharedFont = {
  page?: string;
  family: 'Sans' | 'Serif' | 'Mono' | 'Custom';
  custom?: string;
  size?: number;
};

const safeCustom = (value: unknown) =>
  typeof value === 'string' && /^[\p{L}\p{N} _-]{1,100}$/u.test(value.trim())
    ? value.trim()
    : undefined;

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
