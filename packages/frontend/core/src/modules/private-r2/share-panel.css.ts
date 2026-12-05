import { globalStyle, style } from '@vanilla-extract/css';

import { accessForm } from './access-form.css';
export const description = style({
  color: 'var(--affine-text-secondary-color, #777)',
  fontSize: 12,
  lineHeight: '20px',
  padding: '8px 4px 0',
});
export const menu = style({
  width: '340px',
  maxWidth: 'calc(100vw - 24px)',
  maxHeight: '562px',
  padding: '12px',
});

export const passwordField = style({
  position: 'relative',
  display: 'flex',
  width: '100%',
  alignItems: 'center',
});
export const passwordInput = style({ width: '100%', boxSizing: 'border-box' });
export const passwordToggle = style({
  position: 'absolute',
  right: 4,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
});
globalStyle(`${accessForm} input.${passwordInput}`, { paddingRight: 40 });
globalStyle(`${accessForm} button.${passwordToggle}`, {
  width: 28,
  height: 28,
  minHeight: 0,
  padding: 4,
  border: 0,
  borderRadius: 4,
  background: 'transparent',
  color: 'var(--affine-text-secondary-color, #777)',
});
globalStyle(`${passwordToggle} svg`, { width: 18, height: 18 });
