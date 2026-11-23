// Criterion 1 (R1 to R3): start the app, land on the Dashboard, see sample data in every section.
import { expect, rowNames, test } from '../fixtures';

test('/ opens the Dashboard with sample data', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
  await expect(page.getByText('How sales are going')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Key figures' })).toContainText('$');
  await expect(page.getByRole('heading', { name: 'Follow-ups' })).toBeVisible();
  await expect(page.locator('.item').first()).toBeVisible();
  await expect(page.locator('.ev')).toHaveCount(10);
});

test('the sidebar lists the five sections in order and marks the current one', async ({ page }) => {
  await page.goto('/dashboard');
  const nav = page.getByRole('navigation', { name: 'Sections' });
  await expect(nav.getByRole('link')).toHaveText(['Dashboard', 'Organizations', 'Contacts', 'Deals', 'Pipeline']);
  for (const [label, path, rows] of [
    ['Organizations', '/organizations', 20],
    ['Contacts', '/contacts', 55],
    ['Deals', '/deals', 60],
  ] as const) {
    await nav.getByRole('link', { name: label }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(nav.getByRole('link', { name: label })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(label);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect.poll(async () => (await rowNames(page)).length).toBe(rows);
  }
  await nav.getByRole('link', { name: 'Pipeline' }).click();
  await expect(nav.getByRole('link', { name: 'Pipeline' })).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('li.card')).toHaveCount(60);
});

test('a detail page keeps its section marked', async ({ page }) => {
  await page.goto('/deals');
  await page.locator('table.data-table tbody tr').first().getByRole('link').first().click();
  await expect(page).toHaveURL(/\/deals\/\d+$/);
  await expect(page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Deals' })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

test('an unknown address shows Page not found with a link back', async ({ page }) => {
  await page.goto('/no-such-page');
  await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
  await page.getByRole('link', { name: 'Go to the Dashboard', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
});
