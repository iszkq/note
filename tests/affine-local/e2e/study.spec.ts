import { test } from '@affine-test/kit/playwright';
import { openHomePage } from '@affine-test/kit/utils/load-page';
import {
  clickNewPageButton,
  waitForEditorLoad,
} from '@affine-test/kit/utils/page-logic';
import { expect } from '@playwright/test';

test('document Bible popup can copy a reference range without leaving the document', async ({
  page,
}) => {
  await openHomePage(page);
  await clickNewPageButton(page);
  await waitForEditorLoad(page);
  const url = page.url();
  const trigger = page.getByRole('button', { name: '查找圣经经文' });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: '圣经经文' });
  const search = dialog.getByRole('searchbox', { name: '搜索经文或定位' });
  await search.fill('约3:16-17');
  await search.press('Enter');
  await expect(dialog.getByRole('button', { name: '已选 2 节' })).toBeEnabled();
  await dialog.getByRole('button', { name: '复制所选' }).click();
  await expect(dialog.getByText('已复制 2 节经文')).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toMatch(/【约3:16】/u);
  expect(text).toMatch(/【约3:17】/u);
  await expect(
    dialog.getByRole('button', { name: '关闭', exact: true })
  ).toHaveCount(0);
  await dialog.getByRole('heading', { name: '圣经经文' }).click();
  await expect(dialog).toBeVisible();
  await page.mouse.click(2, 2);
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(page).toHaveURL(url);
  await trigger.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('question topics are browsed by chapter or searched across chapters', async ({
  page,
}) => {
  await openHomePage(page);
  await page.getByTestId('workspace-qa-library-button').click();
  const trigger = page.getByRole('button', { name: /选择二级分类/ });
  await trigger.click();
  const picker = page.getByRole('dialog', { name: '选择二级分类' });
  await expect(picker.getByRole('heading', { level: 3 })).toHaveCount(1);
  await picker.getByRole('button', { name: /切换章节/ }).click();
  const chapters = picker.getByRole('group', { name: '章节列表' });
  await expect(picker.locator('select')).toHaveCount(0);
  await chapters.getByRole('button', { name: '启示录2-3章' }).click();
  await expect(picker.getByRole('heading', { level: 3 })).toHaveText(
    '启示录2-3章'
  );
  await expect(picker.getByRole('button', { name: /切换章节/ })).toBeFocused();
  const search = picker.getByRole('searchbox', { name: '搜索小类' });
  await search.fill('1:9～20');
  await picker.getByRole('button', { name: /1:9.*20/ }).click();
  await expect(picker).toBeHidden();
  await expect(trigger).toHaveAccessibleName(/1:9.*20/);
  await expect(page.getByRole('article').first()).toContainText(/1:9.*20/);

  await page.getByRole('button', { name: /选择一级分类/ }).click();
  const chapterPicker = page.getByRole('dialog', { name: '选择一级分类' });
  await expect(chapterPicker.locator('select')).toHaveCount(0);
  await chapterPicker.getByRole('button', { name: '启示录4章' }).click();
  await expect(page.getByRole('article').first()).toContainText('启示录4章');
  await expect(trigger).toHaveAccessibleName(/全部小类/);
});

test('both writing modes leave room for focus rings across wrapped blanks', async ({
  page,
}) => {
  await openHomePage(page);
  await page.getByTestId('workspace-recitation-button').click();
  await page.setViewportSize({ width: 640, height: 800 });
  const writing = page.getByRole('region', { name: '启示录背诵默写' });
  for (const mode of ['随机填空', '全章默写']) {
    await writing.getByRole('button', { name: mode }).click();
    const verse = writing.locator('article').filter({ hasText: '1:9' });
    const focused = verse.getByRole('textbox').first();
    await focused.focus();
    await expect(focused).toBeFocused();
    const { overlap, wraps } = await writing
      .locator('article')
      .evaluateAll(articles => {
        let wraps = 0;
        for (const article of articles) {
          const boxes = Array.from(article.querySelectorAll('input'), input =>
            input.getBoundingClientRect()
          );
          for (const [i, a] of boxes.entries()) {
            for (const b of boxes.slice(i + 1)) {
              if (Math.abs(a.top - b.top) < 2) continue;
              wraps++;
              if (
                a.bottom + 4 > b.top &&
                a.right + 4 > b.left &&
                a.left - 4 < b.right
              ) {
                return { overlap: true, wraps };
              }
            }
          }
        }
        return { overlap: false, wraps };
      });
    expect(wraps).toBeGreaterThan(0);
    expect(overlap).toBe(false);
  }
});

test('recitation changes chapters in a scrollable grid without discarding the same chapter', async ({
  page,
}) => {
  await openHomePage(page);
  await page.getByTestId('workspace-recitation-button').click();
  await page.setViewportSize({ width: 640, height: 800 });
  const trigger = page.getByRole('button', { name: /选择启示录章节/ });
  const chapterPicker = page.getByRole('dialog', { name: '选择启示录章节' });
  const firstBlank = page.getByRole('textbox').first();
  await firstBlank.fill('练习答案');
  await trigger.click();
  await expect(chapterPicker.locator('select')).toHaveCount(0);
  await chapterPicker.getByRole('button', { name: '第 1 章' }).click();
  await expect(firstBlank).toHaveValue('练习答案');
  await trigger.click();
  await chapterPicker.getByRole('button', { name: '第 22 章' }).click();
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAccessibleName(/第 22 章/);
  await expect(page.getByRole('article').first()).toContainText('22:1');
  await expect(firstBlank).toHaveValue('');
});

test('shared puzzle restores settings and checks a submitted order', async ({
  page,
}) => {
  await page.goto('/qsl/challenge?count=1&difficulty=10&seed=1');
  await expect(page.getByRole('spinbutton')).toHaveValue('1');
  await expect(page.getByRole('radio', { name: '高手 · 10 秒' })).toBeChecked();
  await page.getByRole('button', { name: '开始挑战' }).click();
  const options = page.getByRole('group', { name: '待选分句' });
  const slots = page.getByRole('group', { name: '答题位置' });
  await options.getByRole('button').first().click();
  await expect(options.getByRole('button').first()).toBeDisabled();
  await slots.getByRole('button').first().click();
  await expect(options.getByRole('button').first()).toBeEnabled();
  await page.getByRole('button', { name: '完成', exact: true }).click();
  await expect(page.getByText('顺序有误', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '重新挑战' }).click();
  await expect(page.getByRole('spinbutton')).toHaveValue('1');
});

test('correct puzzles score, finish, and can be played again', async ({
  page,
}) => {
  await page.clock.install();
  await page.goto('/qsl/challenge?count=1&difficulty=10&seed=1');
  await page.getByRole('button', { name: '开始挑战' }).click();
  const clauses = page.getByRole('group', { name: '待选分句' });
  await clauses.getByRole('button', { name: /^众天使都站/ }).click();
  await clauses.getByRole('button', { name: /^在宝座前面伏/ }).click();
  await page.getByRole('button', { name: '完成', exact: true }).click();
  await expect(page.getByText(/本轮正确，获得 \d+ 分/)).toBeVisible();
  await expect(page.locator('[data-result="correct"]')).toHaveCount(2);
  await page.getByRole('button', { name: '查看结果' }).click();
  await expect(page.getByRole('heading', { name: '挑战完成！' })).toBeVisible();
  await page.getByRole('button', { name: '再次挑战' }).click();
  await page.getByRole('button', { name: '开始挑战' }).click();
  await page.clock.fastForward(10_500);
  await expect(page.getByText('时间到', { exact: true })).toBeVisible();
});

test('puzzle cells grow with their selected phrase and keep their width when graded', async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 750 });
  await page.goto('/qsl/challenge?count=1&difficulty=25&seed=2055');
  await page.getByRole('button', { name: '开始挑战' }).click();
  await expect(
    page.getByRole('heading', { name: '启示录 2:22' })
  ).toBeVisible();
  const slots = page
    .getByRole('group', { name: '答题位置' })
    .getByRole('button');
  const widths = () =>
    slots.evaluateAll(buttons =>
      buttons.map(button => Math.round(button.getBoundingClientRect().width))
    );
  const before = await widths();
  expect(new Set(before).size).toBe(1);
  await page.getByRole('button', { name: '我要叫她病卧在床。' }).click();
  await page.getByRole('button', { name: '看哪，' }).click();
  const filled = await widths();
  expect(filled[0]).toBeGreaterThan(filled[1]);
  await page.getByRole('button', { name: '完成', exact: true }).click();
  await expect(slots.first()).toHaveAccessibleName(/顺序有误/);
  expect(await widths()).toEqual(filled);
});

test('Revelation 4:11 keeps the closing quote in the final phrase', async ({
  page,
}) => {
  await page.goto('/qsl/challenge?count=1&difficulty=25&seed=2311');
  await page.getByRole('button', { name: '开始挑战' }).click();
  await expect(
    page.getByRole('heading', { name: '启示录 4:11' })
  ).toBeVisible();
  const options = page.getByRole('group', { name: '待选分句' });
  await expect(options.getByRole('button')).toHaveCount(5);
  await expect(
    options.getByRole('button', { name: '”', exact: true })
  ).toHaveCount(0);
  await expect(
    options.getByRole('button', {
      name: '并且万物是因你的旨意被创造而有的。”',
      exact: true,
    })
  ).toBeVisible();
});
