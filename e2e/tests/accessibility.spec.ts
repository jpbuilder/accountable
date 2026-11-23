// Criteria 7 and 8 (R21, decision 16): an axe scan of every page, and of the dialogs, finds no
// serious or critical problems.
import AxeBuilder from '@axe-core/playwright';
import { type Page } from '@playwright/test';
import { expect, test } from '../fixtures';

async function scan(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  return results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.map((node) => node.target.join(' ')).slice(0, 3).join(', ')})`);
}

const PAGES = ['/dashboard', '/organizations', '/organizations/1', '/contacts', '/contacts/1', '/deals', '/deals/1', '/pipeline', '/no-such-page'];

for (const path of PAGES) {
  test(`no serious or critical problems on ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(await scan(page)).toEqual([]);
  });
}

test('no serious or critical problems in the dialogs', async ({ page }) => {
  await page.goto('/deals');
  await page.getByRole('button', { name: 'Add deal' }).click();
  await page.getByRole('dialog', { name: 'Add deal' }).getByRole('button', { name: 'Save' }).click();
  expect(await scan(page)).toEqual([]);
  await page.keyboard.press('Escape');

  const first = (await page.locator('table.data-table tbody tr td:first-child a').first().textContent())!;
  await page.getByRole('button', { name: `Delete ${first}`, exact: true }).click();
  await expect(page.getByRole('dialog', { name: `Delete ${first}?` })).toBeVisible();
  expect(await scan(page)).toEqual([]);
  await page.keyboard.press('Escape');

  await page.goto('/contacts/1');
  await page.getByRole('button', { name: 'Log activity' }).click();
  await expect(page.getByRole('dialog', { name: 'Log activity' })).toBeVisible();
  expect(await scan(page)).toEqual([]);
});

test('every page has one main heading and a title', async ({ page }) => {
  for (const path of PAGES) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page).toHaveTitle(/· Accountable$/);
  }
});
