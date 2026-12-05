import { cssVarV2 } from '@toeverything/theme/v2';
import { globalStyle, style } from '@vanilla-extract/css';

const border = cssVarV2('layer/insideBorder/border');
const mutedText = cssVarV2('text/secondary');
export const panel = style({
  border: '1px solid ' + border,
  borderRadius: 14,
  margin: '0 0 24px',
  background: cssVarV2('layer/background/primary'),
  padding: 20,
});
export const summary = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  flexWrap: 'wrap',
  gap: 12,
});
export const heading = style({
  margin: '4px 0 5px',
  fontSize: 19,
  fontWeight: 650,
});
export const eyebrow = style({
  fontSize: 11,
  fontWeight: 650,
  letterSpacing: '.06em',
  color: mutedText,
});
export const muted = style({
  margin: 0,
  color: mutedText,
  fontSize: 12,
  lineHeight: 1.6,
});
export const error = style({ color: cssVarV2('status/error'), fontSize: 13 });
export const total = style({
  fontSize: 27,
  lineHeight: 1.1,
  letterSpacing: '-.03em',
  fontVariantNumeric: 'tabular-nums',
  whiteSpace: 'nowrap',
});
export const toolbar = style({
  display: 'flex',
  gap: 8,
  justifyContent: 'space-between',
  alignItems: 'center',
  flexWrap: 'wrap',
  margin: '16px 0 12px',
});
export const buttons = style({ display: 'flex', gap: 7, flexWrap: 'wrap' });
export const scope = style({
  display: 'inline-flex',
  gap: 2,
  border: '1px solid ' + border,
  padding: 3,
  borderRadius: 8,
});
globalStyle(scope + ' button', {
  border: 0,
  background: 'transparent',
  color: mutedText,
  font: 'inherit',
  fontSize: 12,
  minHeight: 27,
  borderRadius: 5,
  padding: '0 9px',
  cursor: 'pointer',
});
globalStyle(scope + ' button[aria-pressed=true]', {
  background: cssVarV2('layer/background/hoverOverlay'),
  color: cssVarV2('text/primary'),
  fontWeight: 600,
});
export const bar = style({
  display: 'flex',
  minHeight: 16,
  borderRadius: 6,
  background: cssVarV2('layer/background/hoverOverlay'),
  gap: 1,
  margin: '14px 0 8px',
});
export const segment = style({
  display: 'block',
  flexBasis: 0,
  minWidth: 3,
  border: 0,
  borderRadius: 3,
  padding: 0,
  cursor: 'help',
  selectors: {
    '&:hover': { filter: 'brightness(1.16)' },
    '&:focus-visible': { outline: '2px solid currentColor', outlineOffset: 2 },
  },
});
export const rows = style({ listStyle: 'none', margin: 0, padding: 0 });
export const row = style({
  display: 'grid',
  gridTemplateColumns:
    '8px minmax(110px, 1fr) max-content minmax(70px, max-content)',
  alignItems: 'center',
  gap: 9,
  padding: '13px 0',
  borderBottom: '1px solid ' + border,
  '@media': {
    'screen and (max-width: 480px)': {
      gridTemplateColumns: '8px minmax(90px, 1fr) auto',
      gap: 6,
    },
  },
});
export const dot = style({
  width: 8,
  height: 8,
  borderRadius: '50%',
  alignSelf: 'start',
  marginTop: 6,
});
export const rowTitle = style({
  minWidth: 0,
  display: 'grid',
  gap: 4,
  fontSize: 13,
});
export const quantity = style({
  textAlign: 'right',
  fontSize: 13,
  fontVariantNumeric: 'tabular-nums',
  whiteSpace: 'nowrap',
});
globalStyle(quantity + ' small', {
  display: 'block',
  color: mutedText,
  marginTop: 3,
});
export const action = style({
  display: 'flex',
  justifyContent: 'end',
  '@media': { 'screen and (max-width: 480px)': { gridColumn: '2 / -1' } },
});
export const manage = style({
  marginTop: 16,
  border: '1px solid ' + border,
  borderRadius: 9,
  padding: 12,
});
globalStyle(manage + ' h3', { margin: '0 0 4px', fontSize: 14 });
export const shareRows = style({
  padding: 0,
  margin: 0,
  listStyle: 'none',
  maxHeight: 290,
  overflowY: 'auto',
});
globalStyle(shareRows + ' li', {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 8,
  borderTop: '1px solid ' + border,
  padding: '8px 2px',
});
globalStyle(shareRows + ' label', {
  display: 'flex',
  alignItems: 'center',
  gap: 7,
  minWidth: 0,
  overflowWrap: 'anywhere',
});
