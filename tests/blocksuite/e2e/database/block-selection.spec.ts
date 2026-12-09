import type { DatabaseBlockModel } from '@blocksuite/affine-model';
import { expect } from '@playwright/test';

import { clickBlockDragHandle } from '../utils/actions/drag.js';
import {
  enterPlaygroundRoom,
  initEmptyDatabaseState,
} from '../utils/actions/misc.js';
import { assertBlockSelections } from '../utils/asserts.js';
import { test } from '../utils/playwright.js';

for (const viewType of ['table', 'calendar', 'kanban'] as const) {
  test(`${viewType}: the left handle selects the database, not a record`, async ({
    page,
  }) => {
    await enterPlaygroundRoom(page);
    const { databaseId, noteId } = await initEmptyDatabaseState(page);
    const paragraphId = await page.evaluate(
      ({ databaseId, noteId, viewType }) => {
        const { doc, $blocksuite } = window;
        const model = doc.getModelById(databaseId) as DatabaseBlockModel;
        const dataSource =
          new $blocksuite.blocks.database.DatabaseBlockDataSource(model);
        const viewId = dataSource.viewManager.views$.value[0];
        if (viewType !== 'table') {
          dataSource.viewManager.viewChangeType(viewId, viewType);
        }
        dataSource.rowAdd('end');
        return doc.addBlock(
          'affine:paragraph',
          { text: new $blocksuite.store.Text('Keep this paragraph') },
          noteId
        );
      },
      { databaseId, noteId, viewType }
    );
    await clickBlockDragHandle(page, databaseId);
    await assertBlockSelections(page, [databaseId]);
    await page.mouse.move(1, 1);
    await assertBlockSelections(page, [databaseId]);
    await page.keyboard.press('Escape');
    await assertBlockSelections(page, []);

    const paragraph = page.locator(`[data-block-id="${paragraphId}"] v-text`);
    await paragraph.click({ position: { x: 1, y: 6 } });
    await page.keyboard.press('Home');
    await page.keyboard.press('Backspace');
    await assertBlockSelections(page, [databaseId]);
    await expect(paragraph).toHaveText('Keep this paragraph');
    await page.keyboard.press('Backspace');
    await expect(page.locator('affine-database')).toHaveCount(0);
    await expect(paragraph).toHaveText('Keep this paragraph');
  });
}
