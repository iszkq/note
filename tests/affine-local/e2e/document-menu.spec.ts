import { test } from '@affine-test/kit/playwright';
import { openHomePage } from '@affine-test/kit/utils/load-page';
import {
  clickNewPageButton,
  waitForEditorLoad,
} from '@affine-test/kit/utils/page-logic';
import { expect } from '@playwright/test';

test('document menu no longer offers version history', async ({ page }) => {
  await openHomePage(page);
  await clickNewPageButton(page, 'Document menu');
  await waitForEditorLoad(page);
  await page.getByTestId('header-dropDownButton').click();
  await expect(page.getByTestId('editor-option-menu-info')).toBeVisible();
  await expect(page.getByTestId('editor-option-menu-import')).toBeVisible();
  await expect(page.getByTestId('editor-option-menu-history')).toHaveCount(0);
});
