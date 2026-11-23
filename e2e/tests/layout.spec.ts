// Criterion 7 (R15, R20): at 1280 px there is no sideways scrolling, and the six pipeline columns
// fit on the screen.
import { expect, test } from '../fixtures';

test.use({ viewport: { width: 1280, height: 800 } });

for (const path of ['/dashboard', '/organizations', '/organizations/1', '/contacts', '/contacts/1', '/deals', '/deals/1', '/pipeline']) {
  test(`no sideways scrolling on ${path} at 1280 px`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  });
}

test('the six pipeline columns fit on the screen at 1280 px', async ({ page }) => {
  await page.goto('/pipeline');
  const lanes = page.locator('section.lane');
  await expect(lanes).toHaveCount(6);
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  for (const lane of await lanes.all()) {
    const box = (await lane.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.width).toBeGreaterThan(130);
  }
});

test('the record tables fit with their Edit and Delete buttons at 1280 px', async ({ page }) => {
  for (const path of ['/organizations', '/contacts', '/deals']) {
    await page.goto(path);
    const button = page.locator('table.data-table tbody tr').first().getByRole('button', { name: /^Delete / });
    const box = (await button.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(1280);
  }
});
