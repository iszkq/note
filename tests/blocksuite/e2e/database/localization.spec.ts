import { expect } from '@playwright/test';

import {
  enterPlaygroundRoom,
  focusRichText,
  initEmptyParagraphState,
  type,
} from '../utils/actions/index.js';
import { test } from '../utils/playwright.js';

test('Chinese shows all three database commands and database view menus', async ({
  page,
}) => {
  await enterPlaygroundRoom(page);
  await initEmptyParagraphState(page);
  await page.evaluate(() => (document.documentElement.lang = 'zh-Hans'));
  await focusRichText(page);
  await type(page, '/database');

  const table = page.getByTestId('Table View');
  const calendar = page.getByTestId('Calendar View');
  const kanban = page.getByTestId('Kanban View');
  await expect(table).toContainText('表格视图');
  await expect(calendar).toContainText('日历视图');
  await expect(kanban).toContainText('在看板上展示条目。');
  await table.click();

  const database = page.locator('affine-database');
  await expect(database.locator('.database-view-button .name')).toHaveText(
    '表格视图'
  );
  const title = database
    .locator('.affine-database-column')
    .filter({ hasText: /^标题$/ });
  await title.click({ button: 'right' });
  await expect(page.getByText('升序排列', { exact: true })).toBeVisible();
  await expect(page.getByText('在右侧插入列', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');

  const addView = database.getByTestId('database-add-view-button');
  await addView.click();
  await page.getByText('日历视图', { exact: true }).click();
  await expect(database.locator('.calendar-title')).toContainText('月');
  await addView.click();
  await page.getByText('看板视图', { exact: true }).click();
  await expect(
    database.locator('affine-data-view-kanban-group').first()
  ).toBeVisible();
});
