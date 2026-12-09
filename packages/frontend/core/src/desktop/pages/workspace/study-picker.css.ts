import { cssVar } from '@toeverything/theme';
import { globalStyle, style } from '@vanilla-extract/css';

const background = cssVar('backgroundPrimaryColor');
const surface = cssVar('backgroundSecondaryColor');
const primary = cssVar('primaryColor');
const border = `1px solid ${cssVar('borderColor')}`;

export const optionList = style({
  maxHeight: 'min(42dvh, 320px)',
  overflow: 'auto',
  overscrollBehavior: 'contain',
  scrollbarGutter: 'stable',
  padding: '6px 4px 6px 2px',
});

export const optionGrid = style({
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(min(125px, 100%), 1fr))',
  gap: 6,
  paddingBlock: 4,
});
export const option = style({
  boxSizing: 'border-box',
  border,
  borderRadius: 7,
  background: surface,
  color: cssVar('textPrimaryColor'),
  padding: '7px 9px',
  textAlign: 'start',
  fontSize: 13,
  overflowWrap: 'anywhere',
  cursor: 'pointer',
  minHeight: 34,
  ':hover': { background: cssVar('hoverColor') },
  selectors: {
    '&[aria-pressed="true"]': {
      borderColor: primary,
      background: `color-mix(in srgb, ${primary} 10%, ${background})`,
    },
  },
});

export const dialog = style({
  boxSizing: 'border-box',
  width: 'min(620px, calc(100% - 24px))',
  maxHeight: 'min(84dvh, 800px)',
  padding: 'clamp(14px, 3vw, 24px)',
  color: cssVar('textPrimaryColor'),
  background,
  border,
  borderRadius: 14,
  boxShadow: cssVar('overlayShadow'),
  overflow: 'auto',
});
globalStyle(`${dialog}::backdrop`, { background: 'rgba(0,0,0,0.32)' });
export const dialogHeader = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 8,
  marginBottom: 16,
});
globalStyle(`${dialogHeader} h2`, { margin: 0, fontSize: 22 });
