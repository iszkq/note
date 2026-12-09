import { cssVar } from '@toeverything/theme';
import { globalStyle, style } from '@vanilla-extract/css';

const border = `1px solid ${cssVar('borderColor')}`;
const primary = cssVar('primaryColor');
const secondary = cssVar('textSecondaryColor');
const background = cssVar('backgroundPrimaryColor');
const surface = cssVar('backgroundSecondaryColor');
const error = cssVar('errorColor');

export const page = style({
  width: '100%',
  height: '100%',
  overflowY: 'auto',
  overscrollBehavior: 'contain',
  containerType: 'inline-size',
  background,
  color: cssVar('textPrimaryColor'),
  fontFamily: cssVar('fontFamily'),
  colorScheme: 'inherit',
});

globalStyle(`${page} button, ${page} input, ${page} select`, {
  color: 'inherit',
  font: 'inherit',
  boxSizing: 'border-box',
});
globalStyle(`${page} :focus-visible`, {
  outline: `2px solid ${primary}`,
  outlineOffset: 2,
});

export const content = style({
  minHeight: '100%',
  maxWidth: 1160,
  marginInline: 'auto',
  paddingInline: 'clamp(16px, 5cqw, 56px)',
  paddingTop: 'clamp(22px, 5cqw, 46px)',
  paddingBottom: 20,
  boxSizing: 'border-box',
});

export const header = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  flexWrap: 'wrap',
  gap: 12,
  marginBottom: 22,
});
globalStyle(`${header} h1`, {
  fontSize: 'clamp(24px, 3.4cqw, 32px)',
  fontWeight: 650,
  lineHeight: 1.3,
  margin: 0,
});

export const select = style({ position: 'relative' });
globalStyle(`${select} select`, {
  appearance: 'none',
  minHeight: 36,
  minWidth: 108,
  padding: '7px 32px 7px 12px',
  background,
  border,
  borderRadius: 8,
  cursor: 'pointer',
  fontSize: 14,
});
globalStyle(`${select} svg`, {
  width: 16,
  height: 16,
  position: 'absolute',
  insetInlineEnd: 9,
  top: '50%',
  transform: 'translateY(-50%)',
  color: secondary,
  pointerEvents: 'none',
});

export const modeToolbar = style({
  display: 'flex',
  flexWrap: 'wrap',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: 8,
  marginBottom: 18,
});

export const modeList = style({
  display: 'flex',
  flexWrap: 'wrap',
  padding: 3,
  gap: 2,
  background: surface,
  border: border,
  borderRadius: 10,
});
globalStyle(`${modeList} button`, {
  padding: '7px clamp(8px, 1.3cqw, 14px)',
  border: 0,
  borderRadius: 7,
  background: 'transparent',
  color: secondary,
  fontSize: 13,
  whiteSpace: 'nowrap',
  cursor: 'pointer',
});
globalStyle(`${modeList} button[aria-pressed="true"]`, {
  color: cssVar('textPrimaryColor'),
  background,
  boxShadow: `0 0 0 1px ${cssVar('borderColor')}`,
  fontWeight: 600,
});
globalStyle(`${modeList} button:hover`, { color: cssVar('textPrimaryColor') });

const action = style({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  whiteSpace: 'nowrap',
  minHeight: 36,
  border: '1px solid transparent',
  borderRadius: 8,
  padding: '6px 12px',
  cursor: 'pointer',
  selectors: { [`${page} &`]: { fontSize: 14 } },
});
globalStyle(`${action} svg`, { width: 16, height: 16 });
export const button = style([
  action,
  {
    background,
    border,
    ':hover': { background: cssVar('hoverColor') },
  },
]);
export const primaryButton = style([
  action,
  {
    background: primary,
    selectors: { [`${page} &`]: { color: cssVar('pureWhite') } },
    ':hover': { filter: 'brightness(0.92)' },
    ':disabled': { opacity: 0.45, cursor: 'default' },
  },
]);

export const exercise = style({ border, borderRadius: 12 });
export const verse = style({
  display: 'grid',
  gridTemplateColumns: '54px minmax(0, 1fr)',
  alignItems: 'baseline',
  gap: 'clamp(8px, 2cqw, 20px)',
  padding: '12px clamp(10px, 2.5cqw, 26px)',
  selectors: { '& + &': { borderTop: border } },
  '@container': {
    '(width < 480px)': { gridTemplateColumns: '35px minmax(0, 1fr)' },
  },
});
export const reference = style({
  color: secondary,
  fontVariantNumeric: 'tabular-nums',
  fontSize: 13,
});
export const verseText = style({
  fontSize: 'var(--affine-font-base)',
  lineHeight: 2.35,
  overflowWrap: 'anywhere',
});

export const blank = style({
  display: 'inline-flex',
  flexDirection: 'column',
  maxWidth: 'calc(100% - 4px)',
  verticalAlign: 'baseline',
  borderRadius: 6,
  // Reserve space around each line for the input's focus outline.
  margin: '6px 2px',
});
globalStyle(`${blank} input`, {
  maxWidth: '100%',
  minHeight: '1.8em',
  lineHeight: 1.5,
  padding: '2px 8px',
  background: surface,
  border: 0,
  borderBottom: `1px solid ${cssVar('borderColor')}`,
  borderRadius: '5px 5px 2px 2px',
});
globalStyle(`${blank} input[data-result="correct"]`, {
  background: `color-mix(in srgb, ${primary} 7%, ${background})`,
  borderColor: primary,
});
globalStyle(`${blank} input[data-result="wrong"]`, {
  background: `color-mix(in srgb, ${error} 7%, ${background})`,
  borderColor: error,
});
export const correction = style({
  color: error,
  lineHeight: 1.55,
  fontSize: '0.84em',
  padding: '3px 4px 0',
});

export const checkBar = style({
  position: 'sticky',
  bottom: 0,
  background,
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: 8,
  padding: '12px 0',
  paddingInlineEnd: 44,
  borderTop: border,
  color: secondary,
  fontSize: 13,
});

export const puzzlePanel = style({
  display: 'grid',
  alignItems: 'start',
  gap: 16,
  border,
  borderRadius: 12,
  padding: 'clamp(16px, 4cqw, 36px)',
  fontSize: 14,
});
globalStyle(`${puzzlePanel} h2`, { margin: 0, fontSize: 21, lineHeight: 1.4 });
globalStyle(`${puzzlePanel} p`, {
  color: secondary,
  margin: 0,
  lineHeight: 1.7,
});
export const count = style({
  display: 'flex',
  flexWrap: 'wrap',
  gap: 12,
  alignItems: 'center',
});
globalStyle(`${count} input`, {
  width: 'min(180px, 100%)',
  minWidth: 0,
  padding: '7px 10px',
  border,
  borderRadius: 8,
  background,
});

export const difficulty = style({
  display: 'flex',
  flexWrap: 'wrap',
  gap: 8,
  padding: 0,
  border: 0,
  margin: 0,
  minWidth: 0,
});
globalStyle(`${difficulty} legend`, { marginBottom: 8, color: secondary });
globalStyle(`${difficulty} label`, {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  padding: '6px 10px',
  border,
  borderRadius: 8,
  cursor: 'pointer',
});
globalStyle(`${difficulty} input`, {
  appearance: 'auto',
  width: 14,
  height: 14,
  margin: 0,
  accentColor: primary,
});

export const roundHeader = style({
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: 10,
  flexWrap: 'wrap',
});
export const roundStats = style({
  display: 'flex',
  gap: 12,
  alignItems: 'center',
  color: secondary,
  fontVariantNumeric: 'tabular-nums',
});
globalStyle(`${roundStats} strong`, { color: primary });
export const tokens = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 7,
  minWidth: 0,
});
export const puzzleArea = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  boxSizing: 'border-box',
  gap: 7,
  minWidth: 0,
  minHeight: 68,
  background: surface,
  padding: 12,
  border: `1px dashed ${cssVar('borderColor')}`,
  borderRadius: 10,
});
export const puzzleToken = style({
  background,
  border,
  borderRadius: 8,
  maxWidth: '100%',
  padding: '6px 10px',
  lineHeight: 1.5,
  overflowWrap: 'anywhere',
  cursor: 'pointer',
  ':hover': { borderColor: primary },
  ':disabled': { cursor: 'default', opacity: 0.55 },
});
export const puzzleFeedback = style({ display: 'grid', gap: 4 });
export const puzzleActions = style({
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: 8,
});

export const puzzleTimer = style({
  width: '100%',
  height: 9,
  accentColor: primary,
});
export const puzzleSlot = style([
  puzzleToken,
  {
    // The displayed selection determines the width, not the hidden answer.
    flex: '0 0 auto',
    minWidth: 'min(64px, 100%)',
    minHeight: 41,
    whiteSpace: 'normal',
    borderStyle: 'dashed',
    color: secondary,
    ':disabled': { opacity: 1 },
    selectors: {
      '&[data-filled="true"]': {
        color: cssVar('textPrimaryColor'),
        borderStyle: 'solid',
      },
      '&[data-result="correct"]': {
        borderColor: primary,
        background: `color-mix(in srgb, ${primary} 10%, ${background})`,
      },
      '&[data-result="wrong"]': {
        borderColor: error,
        background: `color-mix(in srgb, ${error} 10%, ${background})`,
      },
    },
  },
]);
export const puzzleSetupActions = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 8,
});
export const puzzleShare = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'end',
  padding: 12,
  border,
  borderRadius: 8,
  gap: 8,
  minWidth: 0,
});
globalStyle(`${puzzleShare} label`, {
  display: 'grid',
  flex: '1 1 220px',
  minWidth: 0,
  gap: 5,
  color: secondary,
});
globalStyle(`${puzzleShare} input`, {
  width: '100%',
  minHeight: 36,
  border,
  borderRadius: 8,
  background,
  padding: '6px 10px',
});
export const puzzleLeaderboard = style({
  borderTop: border,
  paddingTop: 12,
});
globalStyle(`${puzzleLeaderboard} ol`, {
  maxHeight: 180,
  overflow: 'auto',
  margin: '8px 0 0',
  paddingInlineStart: '1.5em',
  listStyleType: 'decimal',
});
globalStyle(`${puzzleLeaderboard} li`, {
  padding: '4px 0',
  overflowWrap: 'anywhere',
});
globalStyle(`${puzzleLeaderboard} li span + span`, {
  marginInlineStart: 8,
  color: secondary,
});
