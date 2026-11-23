// Criterion 4 (R13 to R16): drag cards by mouse between columns and within a column; the place
// holds after a refresh; the totals change at once; add a deal in a column; late cards stand out.
import { type Page } from '@playwright/test';
import { columnNames, drag, expect, test } from '../fixtures';

// 1280 px wide, as the spec asks; tall enough that a whole column is on screen while dragging.
test.use({ viewport: { width: 1280, height: 2400 } });

function card(page: Page, name: string) {
  return page.locator('li.card').filter({ has: page.getByRole('link', { name, exact: true }) });
}

async function centreOf(page: Page, name: string, where: 'top' | 'middle' | 'bottom' = 'middle') {
  const box = (await card(page, name).boundingBox())!;
  const y = where === 'top' ? box.y + 10 : where === 'bottom' ? box.y + box.height - 10 : box.y + box.height / 2;
  return { x: box.x + box.width / 2, y };
}

async function openTotals(page: Page) {
  const panel = page.getByRole('region', { name: 'Open deals, New to Negotiation' });
  return {
    count: Number(await panel.locator('.big').nth(0).textContent()),
    value: await panel.locator('.big').nth(1).textContent(),
  };
}

test('drag a card to another column; the deals list shows the new stage and probability', async ({ page }) => {
  await page.goto('/pipeline');
  const name = (await columnNames(page, 'New'))[0];
  const target = (await columnNames(page, 'Proposal'))[0];
  const before = await openTotals(page);
  await drag(page, card(page, name), await centreOf(page, target, 'top'));
  await expect.poll(() => columnNames(page, 'Proposal')).toContain(name);
  expect(await columnNames(page, 'New')).not.toContain(name);
  // Still open, so the open count stays; the card now shows the Proposal probability.
  expect((await openTotals(page)).count).toBe(before.count);
  await expect(card(page, name).locator('.prob')).toHaveText('50%');

  await page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Deals' }).click();
  await page.getByRole('searchbox', { name: 'Search deals' }).fill(name);
  const row = page.getByRole('row', { name: new RegExp(name) });
  await expect(row).toContainText('Proposal');
  await expect(row).toContainText('50%');
});

test('the totals change as soon as a card moves', async ({ page }) => {
  await page.goto('/pipeline');
  const name = (await columnNames(page, 'Negotiation'))[0];
  const value = await card(page, name).locator('.val b').textContent();
  const before = await openTotals(page);
  const wonBefore = Number(await page.getByRole('heading', { name: /^Won/ }).locator('.cnt').textContent().then((t) => t!.split(' ')[0]));
  await drag(page, card(page, name), await centreOf(page, (await columnNames(page, 'Won'))[0], 'top'));
  // Checked straight after the drop, before or as the save returns.
  await expect.poll(async () => (await openTotals(page)).count).toBe(before.count - 1);
  await expect(page.getByRole('heading', { name: /^Won/ }).locator('.cnt')).toContainText(String(wonBefore + 1));
  expect(value).toMatch(/^\$/);
  await expect(card(page, name).locator('.prob')).toHaveText('100%');
});

test('drop a card above, between and below others in its column; the place holds after a refresh', async ({ page }) => {
  await page.goto('/pipeline');
  const start = await columnNames(page, 'Qualified');
  expect(start.length).toBeGreaterThanOrEqual(4);
  const [a, b, c] = start;
  const last = start[start.length - 1];

  // Above: the last card to the top.
  await drag(page, card(page, last), await centreOf(page, a, 'top'));
  await expect.poll(async () => (await columnNames(page, 'Qualified'))[0]).toBe(last);
  await page.reload();
  await expect.poll(async () => (await columnNames(page, 'Qualified'))[0]).toBe(last);

  // Between: the top card (now `last`) to the third place, over `b`.
  await drag(page, card(page, last), await centreOf(page, b, 'bottom'));
  await expect.poll(() => columnNames(page, 'Qualified')).toEqual([a, b, last, c, ...start.slice(3, -1)]);
  await page.reload();
  await expect.poll(() => columnNames(page, 'Qualified')).toEqual([a, b, last, c, ...start.slice(3, -1)]);

  // Below: the first card to the bottom.
  const order = await columnNames(page, 'Qualified');
  await drag(page, card(page, order[0]), await centreOf(page, order[order.length - 1], 'bottom'));
  await expect.poll(async () => (await columnNames(page, 'Qualified')).at(-1)).toBe(order[0]);
  await page.reload();
  await expect.poll(() => columnNames(page, 'Qualified')).toEqual([...order.slice(1), order[0]]);
});

test('a deal added in a column starts at that stage, at the bottom', async ({ page }) => {
  await page.goto('/pipeline');
  await page.getByRole('button', { name: 'Add deal to Proposal' }).click();
  const form = page.getByRole('dialog', { name: 'Add deal to Proposal' });
  await expect(form.getByLabel('Stage')).toHaveCount(0);
  await form.getByLabel('Name').fill('Column added deal');
  await form.getByLabel('Value, USD').fill('8000');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toBeHidden();
  await expect.poll(async () => (await columnNames(page, 'Proposal')).at(-1)).toBe('Column added deal');
  await expect(card(page, 'Column added deal').locator('.prob')).toHaveText('50%');
});

test('late cards show the Late marker in words', async ({ page }) => {
  await page.goto('/pipeline');
  await expect(page.locator('li.card .late')).toHaveCount(4);
  await expect(page.locator('li.card .late').first()).toHaveText(/^Late, \d+ days?$/);
});
