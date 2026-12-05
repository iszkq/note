import { globalStyle, style } from "@vanilla-extract/css";

import { accessForm } from "./access-form.css";
export const description = style({
  color: "var(--affine-text-secondary-color, #777)",
  fontSize: 12,
  lineHeight: "20px",
  padding: "8px 4px 0",
});
export const menu = style({
  width: "288px",
  maxWidth: "calc(100vw - 24px)",
  maxHeight: "min(480px, calc(100vh - 24px))",
  overflowY: "auto",
  padding: "8px 10px 10px",
});

export const compactForm = style({
  gap: 8,
  marginTop: 8,
  fontSize: 13,
});
export const linkRow = style({
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) auto",
  gap: 5,
});
globalStyle(`${linkRow} input`, { minWidth: 0, fontSize: 12 });
export const copy = style({ whiteSpace: "nowrap" });
export const relatedField = style({ minHeight: 28, cursor: "pointer" });
export const passwordRow = style({
  display: "grid",
  gridTemplateColumns: "1fr minmax(100px, 1.15fr)",
  alignItems: "center",
  gap: 6,
});
export const actions = style({
  borderTop: "1px solid var(--affine-border-color, #d8dce2)",
  paddingTop: 7,
  justifyContent: "flex-end",
});
export const revoke = style({ marginRight: "auto" });
globalStyle(
  `${compactForm} input:not([type=checkbox]), ${compactForm} select, ${compactForm} button`,
  {
    minHeight: 30,
    padding: "4px 8px",
  },
);
globalStyle(`${compactForm} button.${revoke}`, {
  color: "var(--affine-error-color, #ba3941)",
  borderColor: "transparent",
  background: "transparent",
});

export const passwordField = style({
  position: "relative",
  display: "flex",
  width: "100%",
  alignItems: "center",
});
export const passwordInput = style({ width: "100%", boxSizing: "border-box" });
export const passwordToggle = style({
  position: "absolute",
  right: 4,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  cursor: "pointer",
});
globalStyle(`${accessForm} input.${passwordInput}`, { paddingRight: 40 });
globalStyle(`${accessForm} button.${passwordToggle}`, {
  width: 28,
  height: 28,
  minHeight: 0,
  padding: 4,
  border: 0,
  borderRadius: 4,
  background: "transparent",
  color: "var(--affine-text-secondary-color, #777)",
});
globalStyle(`${passwordToggle} svg`, { width: 18, height: 18 });
