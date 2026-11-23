// Criterion 6 (R17): the Dashboard's figures match the data, and change when a deal is won or a
// follow-up is added.
import { type Page } from '@playwright/test';
import { expect, test } from '../fixtures';

async function figure(page: Page, label: string): Promise<number> {
  const block = page.getByRole('region', { name: 'Key figures' }).locator(':scope > div').filter({ hasText: label });
  const text = await block.locator('.big').textContent();
  return Number(text!.replace(/[$,]/g, ''));
}

async function funnel(page: Page): Promise<Record<string, number>> {
  const items = page.getByRole('list', { name: 'Deals at each stage or further on' }).getByRole('listitem');
  const result: Record<string, number> = {};
  for (const item of await items.all()) {
    result[(await item.locator('span').first().textContent())!] = Number(await item.locator('.count').textContent());
  }
  return result;
}

test('the figures match the API', async ({ page, request }) => {
  const data = await (await request.get('/api/dashboard')).json();
  await page.goto('/dashboard');
  expect(await figure(page, 'Revenue won')).toBe(Math.round(data.revenue_won.value_cents / 100));
  expect(await figure(page, 'Deals won')).toBe(data.deals_won.count);
  expect(await figure(page, 'Open pipeline')).toBe(Math.round(data.open_pipeline.value_cents / 100));
  expect(await figure(page, 'Expected revenue')).toBe(Math.round(data.expected_revenue.value_cents / 100));
  expect(await funnel(page)).toEqual(
    Object.fromEntries(data.funnel.map((step: { stage: string; count: number }) => [step.stage[0].toUpperCase() + step.stage.slice(1), step.count])),
  );
  await expect(page.getByText('Lost deals are not counted.')).toBeVisible();
  await expect(page.getByRole('table', { name: 'Revenue won by month, USD' }).getByRole('row')).toHaveCount(13);
});

test('marking a deal won changes the revenue, deals won and the funnel', async ({ page, request }) => {
  const negotiation = await (await request.get('/api/deals?stage=negotiation')).json();
  const deal = negotiation.find((item: { is_late: boolean }) => !item.is_late) ?? negotiation[0];
  await page.goto('/dashboard');
  const revenue = await figure(page, 'Revenue won');
  const won = await figure(page, 'Deals won');
  const before = await funnel(page);

  await page.goto(`/deals/${deal.id}`);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const form = page.getByRole('dialog', { name: `Edit ${deal.name}` });
  await form.getByLabel('Stage').selectOption('won');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toBeHidden();

  await page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Dashboard' }).click();
  await expect.poll(() => figure(page, 'Deals won')).toBe(won + 1);
  expect(await figure(page, 'Revenue won')).toBe(revenue + deal.value_cents / 100);
  const after = await funnel(page);
  expect(after.Won).toBe(before.Won + 1);
  expect(after.Negotiation).toBe(before.Negotiation);
  expect(after.New).toBe(before.New);
  await expect(page.getByRole('region', { name: 'Recent activity' }).locator('li').first()).toContainText('Moved from Negotiation to Won');
});

test('a new follow-up shows on the Dashboard', async ({ page, request }) => {
  const contacts = await (await request.get('/api/contacts')).json();
  await page.goto(`/contacts/${contacts[0].id}`);
  await page.getByRole('button', { name: 'Log activity' }).click();
  const form = page.getByRole('dialog', { name: 'Log activity' });
  await form.getByLabel('Description').fill('Send the renewal pack');
  const today = new Date();
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  await form.getByLabel('Follow-up date').fill(iso);
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toBeHidden();
  await page.goto('/dashboard');
  const item = page.getByRole('region', { name: 'Follow-ups' }).locator('li', { hasText: 'Send the renewal pack' });
  await expect(item).toContainText('Due today');
  await expect(page.getByRole('region', { name: 'Recent activity' }).locator('li').first()).toContainText('Note added');
});
