import { globalStyle, style } from '@vanilla-extract/css';

export const accessForm = style({
  display: 'grid',
  gap: 12,
  marginTop: 12,
});

export const formActions = style({
  display: 'flex',
  flexWrap: 'wrap',
  gap: 8,
});

export const field = style({ display: 'grid', gap: 4 });
export const checkboxLabel = style({
  display: 'flex',
  alignItems: 'center',
  gap: 8,
});

globalStyle(`${checkboxLabel} input[type=checkbox]`, {
  appearance: 'auto',
  width: 16,
  height: 16,
  flex: 'none',
});

export const gate = style({
  alignSelf: 'center',
  margin: '0 auto',
  maxWidth: 480,
  padding: 24,
});

globalStyle(
  `${accessForm} input:not([type=checkbox]), ${accessForm} select, ${accessForm} button`,
  {
    minHeight: 36,
    padding: '6px 10px',
    border: '1px solid var(--affine-border-color, #d8dce2)',
    borderRadius: 7,
    background: 'var(--affine-background-primary-color, #fff)',
    color: 'inherit',
    font: 'inherit',
  }
);

globalStyle(`${accessForm} button:not([disabled])`, { cursor: 'pointer' });
globalStyle(`${accessForm} button:disabled`, { opacity: 0.55 });
globalStyle(`${accessForm} button[data-primary=true]`, {
  background: '#1459bd',
  borderColor: '#1459bd',
  color: '#fff',
});
