import { expect } from '@playwright/test';

import {
  assertEdgelessTool,
  createFrame,
  edgelessCommonSetup,
  enterPresentationMode,
  locatorPresentationToolbarButton,
  zoomResetByKeyboard,
} from '../utils/actions/edgeless.js';
import { createMindMap, getMindMapNode } from '../utils/mindmap.js';
import { test } from '../utils/playwright.js';

test('mind map branches remain visible while editing node text', async ({
  page,
}) => {
  await edgelessCommonSetup(page);
  await zoomResetByKeyboard(page);
  const mindmapId = await createMindMap(page, [100, 300]);
  const node = await getMindMapNode(page, mindmapId, [0, 0]);

  const hasPaintedBranches = () =>
    page.evaluate(() => {
      // The default mind map has colored branches but no colored node fills.
      const canvases = document.querySelectorAll<HTMLCanvasElement>(
        'affine-surface canvas'
      );
      return Array.from(canvases).some(canvas => {
        if (!canvas.width || !canvas.height) return false;
        const rgba = canvas
          .getContext('2d')!
          .getImageData(0, 0, canvas.width, canvas.height).data;
        for (let i = 0; i < rgba.length; i += 4) {
          const [r, g, b, a] = rgba.subarray(i, i + 4);
          if (a > 100 && Math.max(r, g, b) - Math.min(r, g, b) > 40) {
            return true;
          }
        }
        return false;
      });
    });

  await expect.poll(hasPaintedBranches).toBe(true);
  await page.mouse.dblclick(
    node.rect.x + node.rect.w / 2,
    node.rect.y + node.rect.h / 2
  );
  const editor = page.locator('edgeless-shape-text-editor .inline-editor');
  await expect(editor).toBeVisible();
  await page.keyboard.insertText('数据治理规划与实施 · A longer node label');
  await expect(editor).toHaveText('数据治理规划与实施 · A longer node label');
  await expect.poll(hasPaintedBranches).toBe(true);

  const getNodeWidth = async () =>
    (await getMindMapNode(page, mindmapId, node.id)).rect.w;
  await expect.poll(getNodeWidth).toBeGreaterThan(node.rect.w);
  const widthAt100Percent = await getNodeWidth();
  await page.evaluate(() => {
    const root = document.querySelector('affine-edgeless-root')!;
    const element = root.gfx.selection.firstElement!;
    root.gfx.viewport.setZoom(1.5, {
      x: element.x,
      y: element.y,
    });
  });
  // The view scales with zoom; the model's text width must not.
  await expect
    .poll(async () => {
      const updated = await getMindMapNode(page, mindmapId, node.id);
      return Math.abs(updated.rect.w / 1.5 - widthAt100Percent);
    })
    .toBeLessThan(2);
  await expect.poll(hasPaintedBranches).toBe(true);

  await editor.dispatchEvent('keydown', {
    key: 'Escape',
    bubbles: true,
    isComposing: true,
  });
  await expect(editor).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);
  await expect.poll(hasPaintedBranches).toBe(true);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const root = document.querySelector('affine-edgeless-root');
        return root?.gfx.selection.selectedIds;
      })
    )
    .toEqual([node.id]);

  await page.keyboard.press('v');
  await assertEdgelessTool(page, 'default');
  await expect(editor).toHaveCount(0);
  await page.keyboard.press('h');
  await assertEdgelessTool(page, 'pan');
  await expect(editor).toHaveCount(0);
  await page.keyboard.press('v');
  await assertEdgelessTool(page, 'default');
});

test('bottom toolbar and menus follow the app language', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await edgelessCommonSetup(page);

  const toolbar = page.locator('edgeless-toolbar-widget');
  const pointer = toolbar.locator('.edgeless-default-button');
  const setLanguage = (language: string) =>
    page.evaluate(lang => {
      document.documentElement.lang = lang;
    }, language);
  const tip = (label: string) =>
    toolbar.locator(
      `affine-tooltip-content-with-shortcut[data-tip="${label}"]`
    );

  await setLanguage('zh-Hans');
  await expect(pointer).toHaveAttribute('aria-label', '选择／移动对象');
  await expect(tip('选择')).toHaveAttribute('data-shortcut', 'V');
  for (const label of ['画框', '链接', '笔记', '画笔', '橡皮擦', '形状']) {
    await expect(tip(label)).toHaveCount(1);
  }
  await expect(tip('画笔')).toHaveAttribute('data-shortcut', 'P');
  await expect(tip('荧光笔')).toHaveAttribute('data-shortcut', 'Shift P');
  await expect(tip('文本')).toHaveAttribute('data-shortcut', 'T');
  await expect(tip('思维导图')).toHaveAttribute('data-shortcut', 'M');
  await pointer.click();
  await expect(pointer).toHaveAttribute('aria-label', '抓手／平移画布');
  await expect(tip('平移')).toHaveAttribute('data-shortcut', 'H');

  await toolbar.locator('.edgeless-frame-button').click();
  await expect(toolbar.locator('edgeless-frame-menu .custom')).toHaveText(
    '自定义'
  );
  await expect(
    toolbar.locator('edgeless-frame-menu [data-name="16:9"]')
  ).toHaveText('16:9');
  await setLanguage('en');
  await expect(tip('Frame')).toHaveCount(1);
  await expect(tip('Pen')).toHaveCount(1);
});

test('pointer tools share a compact shortcut hint', async ({ page }) => {
  await edgelessCommonSetup(page);
  await page.evaluate(() => {
    document.documentElement.lang = 'zh-Hans';
  });

  const pointer = page.locator(
    'edgeless-toolbar-widget .edgeless-default-button'
  );
  await pointer.hover();
  const help = page.getByRole('tooltip').filter({
    has: page.locator(
      'affine-tooltip-content-with-shortcut[data-shortcut="H"]'
    ),
  });
  await expect(help).toBeVisible();
  await expect(
    help.locator('affine-tooltip-content-with-shortcut')
  ).toHaveCount(2);
  for (const [label, shortcut] of [
    ['选择', 'V'],
    ['平移', 'H'],
  ]) {
    await expect(
      help.locator(`affine-tooltip-content-with-shortcut[data-tip="${label}"]`)
    ).toHaveAttribute('data-shortcut', shortcut);
  }

  await page.keyboard.press('h');
  await expect(pointer).toHaveAttribute('aria-label', '抓手／平移画布');
  await page.keyboard.press('v');
  await expect(pointer).toHaveAttribute('aria-label', '选择／移动对象');
});

test('zoom controls show their keyboard shortcuts', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await edgelessCommonSetup(page);
  await page.evaluate(() => {
    document.documentElement.lang = 'zh-Hans';
  });
  const zoomToolbar = page.locator('affine-edgeless-zoom-toolbar-widget');
  const fit = zoomToolbar.getByRole('button', { name: '适合屏幕' });
  const reset = zoomToolbar.getByRole('button', { name: /^恢复原始比例:/ });
  await expect(fit).toHaveAttribute('aria-keyshortcuts', 'Alt+1');
  await expect(reset).toHaveAttribute('aria-keyshortcuts', 'Alt+0');
  await reset.hover();
  const hint = page.getByRole('tooltip').filter({
    has: page.locator(
      'affine-tooltip-content-with-shortcut[data-tip="恢复原始比例"]'
    ),
  });
  await expect(hint).toBeVisible();
});

test('presentation controls stay reachable from the bottom reveal area', async ({
  page,
}) => {
  await edgelessCommonSetup(page);
  await createFrame(page, [100, 100], [200, 200]);
  await createFrame(page, [300, 100], [400, 200]);
  await page.evaluate(() =>
    localStorage.setItem('blocksuite:presentation:hideToolbar', 'true')
  );
  await enterPresentationMode(page);

  const hitArea = page.locator('.edgeless-toolbar-toggle-control');
  await expect(hitArea).toHaveAttribute('data-enable', 'true');
  const area = await hitArea.boundingBox();
  expect(area).not.toBeNull();
  if (!area) return;

  const panel = hitArea.locator('.edgeless-toolbar-smooth-corner');
  const transform = () => panel.evaluate(el => getComputedStyle(el).transform);
  await page.mouse.move(20, 70);
  await expect.poll(transform).not.toBe('none');
  const x = area.x + area.width / 2;
  const bottom = area.y + area.height - 3;
  await page.mouse.move(x, bottom);
  await page.mouse.move(x, area.y + area.height / 2, { steps: 8 });
  await expect.poll(transform).toBe('none');

  const next = locatorPresentationToolbarButton(page, 'next');
  await expect(next).toHaveAttribute('aria-keyshortcuts', 'ArrowRight');
  await next.click();
  await expect(page.locator('.edgeless-frame-navigator-count')).toHaveText(
    '2 / 2'
  );
});
