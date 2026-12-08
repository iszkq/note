import { DefaultTool } from '@blocksuite/affine-block-surface';
import {
  edgelessShortcutHint,
  edgelessToolbarText as t,
} from '@blocksuite/affine-shared/utils';
import { QuickToolMixin } from '@blocksuite/affine-widget-edgeless-toolbar';
import { HandIcon, SelectIcon } from '@blocksuite/icons/lit';
import { effect } from '@preact/signals-core';
import { css, html, LitElement } from 'lit';

import { PanTool } from '../tools';

export class EdgelessDefaultToolButton extends QuickToolMixin(LitElement) {
  static override styles = css`
    .current-icon > svg {
      display: block;
      width: 24px;
      height: 24px;
    }
  `;

  override type = [DefaultTool, PanTool];

  private get _pointerMode() {
    const activeTool = this.edgelessTool?.toolType?.toolName;
    if (activeTool === 'default' || activeTool === 'pan') return activeTool;
    return localStorage.defaultTool === 'pan' ? 'pan' : 'default';
  }

  private _changeTool() {
    this.toolbar.activePopper?.dispose();
    const mode = this._pointerMode;
    const pan = this.active ? mode === 'default' : mode === 'pan';
    if (pan) {
      this.setEdgelessTool(PanTool, { panning: false });
    } else {
      this.setEdgelessTool(DefaultTool);
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (!localStorage.defaultTool) {
      localStorage.defaultTool = 'default';
    }
    this.disposables.add(
      effect(() => {
        const tool = this.gfx.tool.currentToolName$.value;
        if (tool === 'default' || tool === 'pan') {
          localStorage.defaultTool = tool;
        }
      })
    );
  }

  override render() {
    const type = this.edgelessTool?.toolType?.toolName;
    const { active } = this;
    const isPan = this._pointerMode === 'pan';
    const tip = t(isPan ? 'Hand' : 'Select');
    return html`
      <edgeless-tool-icon-button
        class="edgeless-default-button ${type}"
        aria-label=${tip}
        aria-keyshortcuts="V H"
        aria-description=${t('Press V to select or H to pan.')}
        .tooltip=${edgelessShortcutHint([t('Selection'), 'V'], [t('Pan'), 'H'])}
        .tooltipOffset=${8}
        .active=${active}
        .iconContainerPadding=${6}
        .iconSize=${'24px'}
        @click=${this._changeTool}
      >
        <div class="current-icon" aria-hidden="true">
          ${isPan ? HandIcon() : SelectIcon()}
        </div>
        <toolbar-arrow-up-icon></toolbar-arrow-up-icon>
      </edgeless-tool-icon-button>
    `;
  }
}
