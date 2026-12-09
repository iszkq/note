import { cssVar } from '@toeverything/theme';
import { globalStyle, style } from '@vanilla-extract/css';

export const categoryRoot = style({
  display: 'flex',
  flexDirection: 'column',
  height: '100%',
  width: '100%',
  minHeight: 0,
});
export const categoryContent = style({ flex: 1, minHeight: 0 });
export const categories = style({
  display: 'flex',
  gap: 8,
  padding: '12px 28px',
  borderBottom: `1px solid ${cssVar('borderColor')}`,
  background: cssVar('backgroundPrimaryColor'),
  fontFamily: cssVar('fontFamily'),
  '@media': { '(max-width: 600px)': { padding: '12px 16px' } },
});
globalStyle(`${categories} button`, {
  font: 'inherit',
  fontSize: 14,
  padding: '6px 14px',
  border: 0,
  borderRadius: 8,
  color: cssVar('textSecondaryColor'),
  background: 'transparent',
  cursor: 'pointer',
});
globalStyle(`${categories} button[aria-pressed="true"]`, {
  color: cssVar('textPrimaryColor'),
  background: cssVar('hoverColor'),
  fontWeight: 600,
});
globalStyle(`${categories} button:hover`, { background: cssVar('hoverColor') });
globalStyle(`${categories} button:focus-visible`, {
  outline: `2px solid ${cssVar('primaryColor')}`,
  outlineOffset: 2,
});

export const documentSelect = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
  flex: '0 1 480px',
  minWidth: 0,
  textAlign: 'left',
});
export const documentLabel = style({
  overflow: 'hidden',
  whiteSpace: 'nowrap',
  textOverflow: 'ellipsis',
});
export const dropdownChevron = style({
  width: 7,
  height: 7,
  flexShrink: 0,
  borderRight: '1.5px solid currentColor',
  borderBottom: '1.5px solid currentColor',
  color: cssVar('textSecondaryColor'),
  margin: '0 2px 3px',
  transform: 'rotate(45deg)',
});
globalStyle(`[aria-expanded="true"] > ${dropdownChevron}`, {
  margin: '3px 2px 0',
  transform: 'rotate(225deg)',
});
export const documentPicker = style({
  boxSizing: 'border-box',
  position: 'fixed',
  margin: 0,
  padding: 4,
  overflowY: 'auto',
  overscrollBehavior: 'contain',
  scrollbarWidth: 'thin',
  border: `1px solid ${cssVar('borderColor')}`,
  borderRadius: 12,
  color: cssVar('textPrimaryColor'),
  background: cssVar('backgroundPrimaryColor'),
  boxShadow: cssVar('overlayShadow'),
  fontFamily: cssVar('fontFamily'),
});
export const document = style({
  fontSize: 'var(--bible-font-size)',
  lineHeight: 1.9,
  overflowWrap: 'anywhere',
});
globalStyle(`${document} h2`, {
  display: 'block',
  width: '100%',
  fontSize: '1.1em',
  fontWeight: 600,
  margin: '32px 0 12px',
  lineHeight: 1.6,
});
globalStyle(`${document} > p`, {
  margin: '0 0 20px',
  textIndent: '2em',
  whiteSpace: 'normal',
});
export const documentProgress = style({ textIndent: 0 });
globalStyle(`${document} h3`, {
  display: 'block',
  width: '100%',
  fontSize: '1em',
  fontWeight: 600,
  margin: '28px 0 10px',
  lineHeight: 1.6,
});

export const root = style({
  containerType: 'inline-size',
  display: 'flex',
  flexDirection: 'column',
  height: '100%',
  minHeight: 0,
  width: '100%',
  position: 'relative',
  color: cssVar('textPrimaryColor'),
  background: cssVar('backgroundPrimaryColor'),
  fontFamily: cssVar('fontFamily'),
  fontSize: 14,
});

globalStyle(
  `${root} button, ${root} select, ${root} input, ${root} textarea, ${root} summary`,
  {
    font: 'inherit',
    color: 'inherit',
    boxSizing: 'border-box',
  }
);
globalStyle(`${root} button, ${root} select, ${root} summary`, {
  minHeight: 34,
  border: `1px solid ${cssVar('borderColor')}`,
  borderRadius: 8,
  padding: '6px 12px',
  background: cssVar('backgroundPrimaryColor'),
  cursor: 'pointer',
});
globalStyle(`${root} button:hover, ${root} summary:hover`, {
  background: cssVar('hoverColor'),
});
globalStyle(`${root} button:disabled`, { opacity: 0.4, cursor: 'default' });
globalStyle(`${root} :focus-visible`, {
  outline: `2px solid ${cssVar('primaryColor')}`,
  outlineOffset: 2,
});
globalStyle(`${root} ${documentPicker} > button`, {
  display: 'block',
  width: '100%',
  minHeight: 36,
  padding: '7px 10px',
  border: 0,
  textAlign: 'left',
  lineHeight: 1.45,
  overflowWrap: 'anywhere',
});
globalStyle(`${root} ${documentPicker} > button[aria-current="true"]`, {
  color: cssVar('primaryColor'),
  background: cssVar('hoverColor'),
  fontWeight: 600,
});
globalStyle(`${root} ${documentPicker} > button:focus-visible`, {
  outlineOffset: -2,
});
globalStyle(`${root} input[type="checkbox"], ${root} input[type="range"]`, {
  accentColor: cssVar('primaryColor'),
});
globalStyle(`${root} mark`, {
  color: 'inherit',
  background: `color-mix(in srgb, ${cssVar('primaryColor')} 20%, transparent)`,
  borderRadius: 2,
});

export const controls = style({
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  flexWrap: 'wrap',
});
export const toolbar = style({
  position: 'relative',
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'flex-start',
  gap: 12,
  padding: '16px 28px',
  borderBottom: `1px solid ${cssVar('borderColor')}`,
  '@container': { '(max-width: 600px)': { padding: '12px 16px' } },
});
export const documentToolbar = style([toolbar, { flexWrap: 'nowrap' }]);
export const search = style({
  display: 'flex',
  flex: '1 1 260px',
  maxWidth: 400,
  marginLeft: 'auto',
  gap: 8,
});
export const locationTrigger = style({
  display: 'flex',
  alignItems: 'center',
  gap: 20,
});
export const chapterPicker = style({
  boxSizing: 'border-box',
  margin: 0,
  position: 'fixed',
  padding: 16,
  height: 'min(420px, 60dvh)',
  border: `1px solid ${cssVar('borderColor')}`,
  borderRadius: 12,
  background: cssVar('backgroundPrimaryColor'),
  color: cssVar('textPrimaryColor'),
  fontFamily: cssVar('fontFamily'),
  boxShadow: cssVar('overlayShadow'),
  gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.3fr)',
  gap: 12,
  selectors: {
    '&:popover-open': { display: 'grid' },
    '&[data-compact="true"]': { padding: 8, gap: 6 },
  },
});
export const pickerColumn = style({
  display: 'flex',
  flexDirection: 'column',
  minWidth: 0,
  minHeight: 0,
});
globalStyle(`${pickerColumn} + ${pickerColumn}`, {
  borderLeft: `1px solid ${cssVar('borderColor')}`,
  paddingLeft: 8,
});
globalStyle(`${pickerColumn} h2`, {
  fontSize: 13,
  fontWeight: 600,
  margin: '0 0 10px',
  padding: '4px 6px',
});
export const pickerScroll = style({
  flex: 1,
  minHeight: 0,
  overflowY: 'auto',
  overscrollBehavior: 'contain',
  scrollbarWidth: 'thin',
  padding: 2,
});
globalStyle(`${root} ${pickerScroll} button`, {
  display: 'block',
  width: '100%',
  border: 0,
  textAlign: 'left',
  fontSize: 13,
  padding: '6px 8px',
  minHeight: 34,
});
globalStyle(
  `${root} ${pickerScroll} button[aria-pressed="true"], ${root} ${pickerScroll} button[aria-current="true"]`,
  {
    color: cssVar('primaryColor'),
    background: cssVar('hoverColor'),
    fontWeight: 600,
  }
);
export const chapterGrid = style({
  display: 'grid',
  gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
  gap: 4,
  selectors: {
    [`${chapterPicker}[data-compact="true"] &`]: {
      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    },
  },
});
globalStyle(`${root} ${chapterGrid} button`, {
  textAlign: 'center',
  padding: '6px 2px',
});
globalStyle(`${search} input`, {
  flex: 1,
  width: 0,
  minWidth: 80,
  border: `1px solid ${cssVar('borderColor')}`,
  borderRadius: 8,
  padding: '7px 12px',
  background: cssVar('backgroundPrimaryColor'),
});
export const settings = style({
  flexShrink: 0,
  position: 'relative',
  '@container': { '(max-width: 600px)': { position: 'static' } },
});
globalStyle(`${settings} summary`, { listStyle: 'none' });
export const settingsPanel = style({
  position: 'absolute',
  top: 'calc(100% + 8px)',
  left: 0,
  zIndex: 2,
  width: 220,
  padding: 16,
  display: 'flex',
  flexDirection: 'column',
  gap: 14,
  background: cssVar('backgroundPrimaryColor'),
  border: `1px solid ${cssVar('borderColor')}`,
  borderRadius: 12,
  boxShadow: cssVar('overlayShadow'),
  '@container': { '(max-width: 600px)': { left: 16 } },
});
export const documentSettingsPanel = style({
  '@container': { '(width > 600px)': { left: 'auto', right: 0 } },
});
globalStyle(`${settingsPanel} label`, {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
});
export const searchFilters = style({
  display: 'flex',
  flexWrap: 'wrap',
  gap: 8,
  padding: '12px 28px',
  borderBottom: `1px solid ${cssVar('borderColor')}`,
});
export const scroll = style({
  flex: 1,
  minHeight: 0,
  overflowY: 'auto',
  overscrollBehavior: 'contain',
});
export const readingFrame = style({
  display: 'flex',
  flex: 1,
  minHeight: 0,
  position: 'relative',
});
export const edgeNavigation = style({
  position: 'absolute',
  inset: '50% 12px auto',
  transform: 'translateY(-50%)',
  display: 'flex',
  justifyContent: 'space-between',
  pointerEvents: 'none',
  zIndex: 1,
  '@container': { '(max-width: 600px)': { left: 4, right: 4 } },
});
globalStyle(`${root} ${edgeNavigation} button`, {
  pointerEvents: 'auto',
  width: 36,
  height: 52,
  padding: 0,
  fontSize: 28,
  lineHeight: 1,
  color: cssVar('textSecondaryColor'),
  background: cssVar('backgroundPrimaryColor'),
});
globalStyle(`${root} ${edgeNavigation} button:disabled`, {
  visibility: 'hidden',
});
globalStyle(`${root} ${edgeNavigation} button:hover`, {
  color: cssVar('textPrimaryColor'),
  background: cssVar('hoverColor'),
});
globalStyle(`${root} ${edgeNavigation} button`, {
  '@container': {
    '(max-width: 600px)': { width: 28, height: 44, fontSize: 24 },
  },
});
export const reading = style({
  boxSizing: 'border-box',
  width: '100%',
  margin: '0 auto',
  padding: '40px clamp(56px, 4cqw, 88px) 32px',
  '@container': { '(max-width: 600px)': { padding: '24px 38px' } },
});
export const chapterHeader = style({ marginBottom: 24 });
globalStyle(`${root}[data-compact="true"] ${reading}`, {
  paddingBlock: 12,
});
globalStyle(`${root}[data-compact="true"] ${chapterHeader}`, {
  marginBottom: 10,
});
globalStyle(`${chapterHeader} h1`, {
  margin: '0 0 8px',
  fontSize: 28,
  lineHeight: 1.4,
  fontWeight: 600,
});
globalStyle(`${chapterHeader} p`, {
  margin: 0,
  color: cssVar('textSecondaryColor'),
  fontSize: 13,
});
export const empty = style({
  color: cssVar('textSecondaryColor'),
  padding: '32px 0',
});
export const verses = style({
  fontSize: 'var(--bible-font-size)',
  lineHeight: 2,
});
export const verseBody = style({ minWidth: 0 });
export const verse = style({
  borderRadius: 4,
  padding: '2px 4px',
  overflowWrap: 'anywhere',
  scrollMarginBlock: 32,
  selectors: {
    [`${verses}[data-lines="true"] &`]: { display: 'block', marginBottom: 12 },
    '&[data-selected="true"]': {
      background: `color-mix(in srgb, ${cssVar('primaryColor')} 12%, transparent)`,
    },
    '&[data-located="true"]': {
      outline: `1px solid ${cssVar('primaryColor')}`,
      background: cssVar('hoverColor'),
    },
  },
});
export const verseText = style({
  cursor: 'pointer',
  userSelect: 'text',
  borderRadius: 4,
});
export const verseNumber = style({
  selectors: {
    [`${root} &`]: {
      display: 'inline-block',
      minWidth: '3ch',
      padding: 0,
      marginRight: 12,
      fontSize: 12,
      lineHeight: 'inherit',
      color: cssVar('textSecondaryColor'),
      background: 'transparent',
      border: 0,
      textAlign: 'right',
      fontVariantNumeric: 'tabular-nums',
    },
    [`${verseText}[aria-pressed="true"] &`]: {
      color: cssVar('primaryColor'),
      fontWeight: 600,
    },
    [`${root} &[data-hidden="true"]`]: { display: 'none' },
  },
});
globalStyle(`${verses}[data-lines="true"] ${verseText}`, {
  display: 'grid',
  gridTemplateColumns: '3ch minmax(0, 1fr)',
  columnGap: 16,
  alignItems: 'baseline',
});
globalStyle(`${verses}[data-lines="true"] ${verseNumber}`, {
  marginRight: 0,
  minWidth: 0,
});
globalStyle(`${verses}[data-lines="true"][data-numbers="false"] ${verseText}`, {
  gridTemplateColumns: 'minmax(0, 1fr)',
});
globalStyle(`${verses}[data-search="true"] ${verseText}`, { display: 'block' });
globalStyle(`${verses}[data-search="true"] ${verseNumber}`, {
  display: 'block',
  textAlign: 'left',
  marginBottom: 4,
  lineHeight: 1.6,
});
export const pagination = style({
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: 12,
  marginTop: 36,
  paddingTop: 20,
  borderTop: `1px solid ${cssVar('borderColor')}`,
  fontSize: 13,
  color: cssVar('textSecondaryColor'),
});
export const footer = style({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 8,
  padding: '12px 28px',
  borderTop: `1px solid ${cssVar('borderColor')}`,
  background: cssVar('backgroundPrimaryColor'),
  '@media': { '(max-width: 600px)': { padding: '12px 16px' } },
});
export const status = style({
  selectors: { '&:empty': { display: 'none' } },
  padding: '8px 28px',
  fontSize: 13,
  color: cssVar('textSecondaryColor'),
});
export const selectionReview = style({
  maxHeight: '35%',
  overflowY: 'auto',
  padding: '16px 28px',
  borderTop: `1px solid ${cssVar('borderColor')}`,
  background: cssVar('backgroundSecondaryColor'),
});
export const reviewHeader = style({
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: 12,
});
export const reviewVerse = style({
  display: 'flex',
  alignItems: 'start',
  gap: 12,
  borderBottom: `1px solid ${cssVar('borderColor')}`,
  padding: '12px 0',
});
globalStyle(`${reviewVerse} p`, { flex: 1, margin: 0, lineHeight: 1.8 });
export const copyDialog = style({
  width: 'min(560px, calc(100vw - 40px))',
  maxHeight: '80vh',
  boxSizing: 'border-box',
  padding: 24,
  border: `1px solid ${cssVar('borderColor')}`,
  borderRadius: 12,
  color: cssVar('textPrimaryColor'),
  background: cssVar('backgroundPrimaryColor'),
});
globalStyle(`${copyDialog}::backdrop`, { background: 'rgba(0, 0, 0, 0.35)' });
globalStyle(`${copyDialog} h2`, { fontSize: 20, margin: '0 0 12px' });
globalStyle(`${copyDialog} textarea`, {
  width: '100%',
  height: 240,
  resize: 'vertical',
  padding: 12,
  marginBottom: 16,
  lineHeight: 1.8,
  border: `1px solid ${cssVar('borderColor')}`,
  borderRadius: 8,
  background: cssVar('backgroundSecondaryColor'),
});
