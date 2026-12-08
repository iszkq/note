import { html } from 'lit';

/** Keep related shortcuts on one line without adding toolbar controls. */
export function edgelessShortcutHint(
  ...hints: ReadonlyArray<readonly [label: string, shortcut: string]>
) {
  return html`<span
    style="display: inline-flex; align-items: center; gap: 12px"
  >
    ${hints.map(
      ([label, shortcut]) => html`<affine-tooltip-content-with-shortcut
        data-tip=${label}
        data-shortcut=${shortcut}
      ></affine-tooltip-content-with-shortcut>`
    )}
  </span>`;
}
