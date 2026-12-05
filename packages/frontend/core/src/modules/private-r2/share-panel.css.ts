import { style } from '@vanilla-extract/css';
export const description = style({
  color: 'var(--affine-text-secondary-color, #777)',
  fontSize: 12,
  lineHeight: '20px',
  padding: '8px 4px 0',
});
export const accessHeading = style({
  color: 'var(--affine-text-secondary-color, #777)',
  fontSize: 13,
  padding: '2px 4px',
});
export const accessRow = style({
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '4px',
  fontSize: 14,
});
