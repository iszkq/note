import { cssVar } from '@toeverything/theme';
import { style } from '@vanilla-extract/css';

export const dialog = style({
  selectors: {
    '&[open]': {
      display: 'flex',
      flexDirection: 'column',
      width: 'min(720px, calc(100% - 24px))',
      height: 'min(76dvh, 720px)',
      overflow: 'hidden',
    },
  },
});
export const help = style({
  color: cssVar('textSecondaryColor'),
  margin: '6px 0 10px',
  fontSize: 13,
  lineHeight: 1.55,
});
export const body = style({
  minHeight: 0,
  flex: 1,
});
