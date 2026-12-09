import { expect } from '@playwright/test';

import { type } from './utils/actions/keyboard.js';
import { clickBlockDragHandle } from './utils/actions/drag.js';
import {
  enterPlaygroundRoom,
  focusRichText,
  initEmptyParagraphState,
} from './utils/actions/misc.js';
import {
  assertBlockSelections,
  assertRichTextInlineRange,
  assertRichTexts,
} from './utils/asserts.js';
import { test } from './utils/playwright.js';

test('toggles first-line indent from the slash menu', async ({ page }) => {
  await enterPlaygroundRoom(page);
  await initEmptyParagraphState(page);
  await focusRichText(page);
  await type(page, 'A paragraph with words');
  const paragraph = page.locator('affine-paragraph').first();
  const line = paragraph.locator('v-line').first().locator(':scope > div');
  const changed = paragraph.locator('.first-line-indent');

  await type(page, '/indent');
  await page.getByTestId('First-line indent').click();
  await expect(changed).toHaveCount(1);
  await expect(line).not.toHaveCSS('text-indent', '0px');
  await assertRichTexts(page, ['A paragraph with words']);

  await type(page, '/indent');
  await page.getByTestId('First-line indent').click();
  await expect(changed).toHaveCount(0);
  await assertRichTexts(page, ['A paragraph with words']);
});

test('Enter on one selected text block enters that block without adding a new paragraph', async ({
  page,
}) => {
  await enterPlaygroundRoom(page);
  await initEmptyParagraphState(page);
  await focusRichText(page);
  await type(page, 'Keep these lines');
  await page.keyboard.press('Shift+Enter');
  await type(page, 'in one paragraph');
  await clickBlockDragHandle(page, '2');
  await assertBlockSelections(page, ['2']);

  await page.keyboard.press('Enter');
  await assertRichTexts(page, ['Keep these lines\nin one paragraph']);
  await assertRichTextInlineRange(
    page,
    0,
    'Keep these lines\nin one paragraph'.length,
    0
  );

  await page.keyboard.press('Enter');
  await assertRichTexts(page, ['Keep these lines\nin one paragraph', '']);
});

test('clicking in a gap between text paragraphs focuses existing text instead of appending', async ({
  page,
}) => {
  await enterPlaygroundRoom(page);
  await initEmptyParagraphState(page);
  await focusRichText(page);
  await type(page, 'First');
  await page.keyboard.press('Enter');
  await type(page, 'Second');
  const blocks = page.locator('affine-note affine-paragraph');
  const first = await blocks.nth(0).boundingBox();
  const second = await blocks.nth(1).boundingBox();
  if (!first || !second) throw new Error('Text paragraphs did not render');
  const gap = second.y - (first.y + first.height);
  expect(gap).toBeGreaterThan(2);
  await page.mouse.click(first.x + 45, first.y + first.height + 1);
  await expect(blocks).toHaveCount(2);
  await type(page, '!');
  await assertRichTexts(page, ['First!', 'Second']);
});

test('empty paragraph caret stays separate from the gutter handle after resizing', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 720 });
  await enterPlaygroundRoom(page);
  await initEmptyParagraphState(page);
  await focusRichText(page);
  const text = page.locator('affine-paragraph .inline-editor').first();
  const handle = page.locator('.affine-drag-handle-container:visible');
  for (const width of [1100, 760]) {
    await page.setViewportSize({ width, height: 720 });
    await text.hover({ position: { x: 12, y: 8 } });
    await expect(handle).toBeVisible();
    const box = await text.boundingBox();
    const gutter = await handle.boundingBox();
    if (!box || !gutter) throw new Error('Paragraph or gutter did not render');
    expect(gutter.x + gutter.width).toBeLessThan(box.x);
    await page.mouse.click(box.x + 1, box.y + 8);
    await assertRichTextInlineRange(page, 0, 0, 0);
  }
  await type(page, 'Still edits the same paragraph');
  await assertRichTexts(page, ['Still edits the same paragraph']);
});
