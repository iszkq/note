import { cssVar } from '@toeverything/theme';
import { globalStyle, style } from '@vanilla-extract/css';
const background = cssVar('backgroundPrimaryColor');
const surface = cssVar('backgroundSecondaryColor');
const primary = cssVar('primaryColor');
const secondary = cssVar('textSecondaryColor');
const border = `1px solid ${cssVar('borderColor')}`;
export const library = style({ maxWidth: 1060 });
export const toolbarActions = style({
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: 8,
});
export const filters = style({
  display: 'flex',
  flexWrap: 'wrap',
  gap: 8,
  alignItems: 'center',
});
export const topicFilter = style({
  maxWidth: 'min(220px, 100%)',
  minWidth: 110,
  justifyContent: 'space-between',
});
globalStyle(`${topicFilter} span`, {
  overflow: 'hidden',
  textOverflow: 'ellipsis',
});
globalStyle(`${topicFilter} svg`, { flexShrink: 0, color: secondary });
export const search = style({
  flex: '1 1 230px',
  minWidth: 0,
  minHeight: 36,
  display: 'flex',
  alignItems: 'center',
  gap: 7,
  padding: '0 10px',
  border,
  borderRadius: 8,
  background,
  color: secondary,
  selectors: { '&:focus-within': { borderColor: primary } },
});
globalStyle(`${search} input`, {
  flex: 1,
  width: 0,
  minHeight: 34,
  padding: 0,
  border: 0,
  outline: 'none',
  background,
  color: cssVar('textPrimaryColor'),
  fontSize: 14,
});
globalStyle(`${search} input:focus-visible`, { outline: 'none' });
globalStyle(`${search} svg`, { width: 18, height: 18, flexShrink: 0 });
export const topicSearch = style([search, { marginTop: 14 }]);
export const topicPickerToolbar = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 8,
  flexWrap: 'wrap',
  borderBottom: border,
  paddingBlock: 10,
});
export const chapterToggle = style({
  whiteSpace: 'normal',
  textAlign: 'start',
  selectors: {
    '&[aria-expanded="true"]': { borderColor: primary },
  },
});
globalStyle(`${chapterToggle} span + span`, { color: secondary, fontSize: 12 });
globalStyle(`${chapterToggle} svg`, { flexShrink: 0, color: secondary });
globalStyle(`${chapterToggle}[aria-expanded="true"] svg`, {
  transform: 'rotate(180deg)',
});
export const topicSection = style({ paddingBlock: 8 });
globalStyle(`${topicSection} + ${topicSection}`, { borderTop: border });
globalStyle(`${topicSection} h3`, {
  margin: '0 0 8px',
  fontSize: 13,
  fontWeight: 600,
  color: secondary,
});
export const topicOptions = style({
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(min(125px, 100%), 1fr))',
  gap: 6,
});
export const topicHint = style({
  fontSize: 13,
  color: secondary,
  margin: '10px 0 0',
});
export const resultLine = style({
  display: 'flex',
  justifyContent: 'space-between',
  gap: 12,
  margin: '16px 0 10px',
  color: secondary,
  fontSize: 13,
});
export const results = style({ display: 'grid', gap: 14 });
export const card = style({
  border,
  borderRadius: 12,
  padding: 'clamp(14px, 2.8cqw, 22px)',
  minWidth: 0,
  overflowWrap: 'anywhere',
});
const answerSize = 'var(--affine-font-base, 16px)';
const narrowSize = `clamp(15px, calc(${answerSize} - 2px), 22px)`;
globalStyle(`${card} h2`, {
  margin: '6px 0 14px',
  fontSize: `calc(${answerSize} + 2px)`,
  lineHeight: 1.6,
  fontWeight: 600,
  whiteSpace: 'pre-wrap',
  '@container': {
    '(width < 430px)': { fontSize: `clamp(17px, ${answerSize}, 24px)` },
  },
});
export const cardHeader = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 8,
  color: secondary,
  fontSize: 12,
});
export const cardActions = style({
  display: 'flex',
  flexShrink: 0,
  alignItems: 'center',
  gap: 1,
});
globalStyle(`${cardActions} button`, {
  display: 'grid',
  placeItems: 'center',
  width: 30,
  height: 30,
  padding: 0,
  border: 0,
  borderRadius: 6,
  background: 'transparent',
  cursor: 'pointer',
});
globalStyle(`${cardActions} button:hover`, {
  background: cssVar('hoverColor'),
  color: cssVar('textPrimaryColor'),
});
globalStyle(`${cardActions} svg`, { width: 16, height: 16 });
export const answers = style({
  borderRadius: 8,
  background: surface,
  padding: '12px clamp(10px, 2.2cqw, 18px)',
  fontSize: answerSize,
  lineHeight: 1.8,
  whiteSpace: 'pre-wrap',
  '@container': { '(width < 430px)': { fontSize: narrowSize } },
});
globalStyle(`${answers} p, ${answers} ol`, { margin: 0 });
globalStyle(`${answers} ol`, {
  listStyleType: 'decimal',
  paddingInlineStart: '1.5em',
});
globalStyle(`${answers} li + li`, { marginTop: 9 });
globalStyle(`${answers} li::marker`, {
  color: secondary,
  fontVariantNumeric: 'tabular-nums',
});
export const metadata = style({
  display: 'flex',
  flexWrap: 'wrap',
  gap: '4px 16px',
  marginTop: 12,
  fontSize: 12,
  color: secondary,
  lineHeight: 1.6,
});
export const empty = style({ color: secondary, margin: '38px 0' });
export const pagination = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 14,
  marginTop: 22,
  color: secondary,
  fontSize: 13,
});
globalStyle(`${pagination} button:disabled`, {
  opacity: 0.45,
  cursor: 'default',
});
export const categories = style({ position: 'relative' });
globalStyle(`${categories} summary`, { listStyle: 'none' });
globalStyle(`${categories} summary::-webkit-details-marker`, {
  display: 'none',
});
export const categoryMenu = style({
  position: 'absolute',
  zIndex: 2,
  insetInlineStart: 0,
  top: 'calc(100% + 5px)',
  width: 160,
  padding: 4,
  border,
  borderRadius: 8,
  background,
  boxShadow: cssVar('overlayShadow'),
});
globalStyle(`${categoryMenu} button`, {
  display: 'block',
  width: '100%',
  padding: '8px',
  textAlign: 'start',
  background: 'transparent',
  border: 0,
  borderRadius: 5,
  cursor: 'pointer',
  fontSize: 13,
});
globalStyle(`${categoryMenu} button:hover:not(:disabled)`, {
  background: cssVar('hoverColor'),
});
globalStyle(`${categoryMenu} button:disabled`, {
  opacity: 0.45,
  cursor: 'default',
});
export const form = style({ display: 'grid', gap: 12 });
globalStyle(`${form} label`, {
  display: 'grid',
  gap: 5,
  flex: 1,
  minWidth: 0,
  color: secondary,
  fontSize: 13,
});
globalStyle(`${form} select, ${form} input, ${form} textarea`, {
  width: '100%',
  padding: '8px 10px',
  color: cssVar('textPrimaryColor'),
  background,
  border,
  borderRadius: 7,
  fontSize: 15,
});
globalStyle(`${form} textarea`, {
  resize: 'vertical',
  minHeight: 50,
  lineHeight: 1.55,
});
export const answerField = style({
  display: 'flex',
  alignItems: 'start',
  gap: 8,
});
export const dialogActions = style({
  display: 'flex',
  justifyContent: 'flex-end',
  gap: 8,
  marginTop: 8,
});
export const error = style({ color: cssVar('errorColor'), margin: 0 });
export const deleteDescription = style({
  lineHeight: 1.6,
  overflowWrap: 'anywhere',
});
export const deleteButton = style({
  color: cssVar('errorColor'),
  background: surface,
  border,
  borderRadius: 8,
  padding: '7px 14px',
  cursor: 'pointer',
});
