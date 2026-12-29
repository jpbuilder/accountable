// Criteria 7, 8 and 9 (R21, R25, decision 16): an axe scan of every page, and of the dialogs, finds
// no serious or critical problems, in light mode and again in dark mode. This covers colour contrast.
import AxeBuilder from '@axe-core/playwright';
import { type Page } from '@playwright/test';
import { expect, openUserMenu, test } from '../fixtures';

async function scan(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  return results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.map((node) => node.target.join(' ')).slice(0, 3).join(', ')})`);
}

const PAGES = ['/dashboard', '/organizations', '/organizations/1', '/contacts', '/contacts/1', '/deals', '/deals/1', '/pipeline', '/no-such-page'];

const MODES = ['light', 'dark'] as const;

for (const mode of MODES) {
  test.describe(`${mode} mode`, () => {
    test.beforeEach(async ({ page }) => {
      // Set the saved choice before each page loads, as the user menu saves it (R25).
      await page.addInitScript((theme) => localStorage.setItem('accountable-theme', theme), mode);
    });

    for (const path of PAGES) {
      test(`no serious or critical problems on ${path}`, async ({ page }) => {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        if (mode === 'dark') await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
        else await expect(page.locator('html')).not.toHaveAttribute('data-theme');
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

    test('no serious or critical problems with the search results open', async ({ page }) => {
      await page.goto('/pipeline');
      await expect(page.locator('li.card').first()).toBeVisible();
      const box = page.getByRole('combobox', { name: 'Search Accountable' });
      await box.fill('a');
      const results = page.getByRole('listbox', { name: 'Search results' });
      // All three groups, with one result highlighted, so each colour in the panel is checked.
      await expect(results.getByRole('group')).toHaveCount(3);
      await box.press('ArrowDown');
      await expect(results.getByRole('option').first()).toHaveAttribute('aria-selected', 'true');
      expect(await scan(page)).toEqual([]);

      await box.fill('no such name');
      await expect(page.getByRole('status').filter({ hasText: 'No matches.' })).toBeVisible();
      expect(await scan(page)).toEqual([]);
    });

    test('no serious or critical problems with the user menu open', async ({ page }) => {
      await page.goto('/dashboard');
      await expect(page.locator('.recharts-line-curve')).toBeVisible();
      const panel = await openUserMenu(page);
      await expect(panel.getByRole('radio', { name: mode === 'dark' ? 'Dark' : 'Light' })).toBeChecked();
      expect(await scan(page)).toEqual([]);
    });

    test.describe('signed out', () => {
      test.use({ signedInAs: null });

      test('no serious or critical problems on the sign-in screen', async ({ page }) => {
        await page.goto('/dashboard');
        await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
        if (mode === 'dark') await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
        else await expect(page.locator('html')).not.toHaveAttribute('data-theme');
        expect(await scan(page)).toEqual([]);

        // With its errors showing.
        await page.getByRole('button', { name: 'Sign in' }).click();
        await expect(page.getByText('Enter your password.')).toBeVisible();
        expect(await scan(page)).toEqual([]);
      });
    });
  });
}

test('every page has one main heading and a title', async ({ page }) => {
  for (const path of PAGES) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page).toHaveTitle(/· Accountable$/);
  }
});
