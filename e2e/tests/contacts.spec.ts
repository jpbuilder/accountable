// Criterion 3 (R4 to R6): filter contacts by status; each record's page shows its linked records.
import { expect, rowNames, test } from '../fixtures';

test('filter contacts by lead, qualified and customer', async ({ page }) => {
  await page.goto('/contacts');
  const filters = page.getByRole('group', { name: 'Filter by status' });
  for (const [label, count] of [
    ['Lead', 15],
    ['Qualified', 10],
    ['Customer', 30],
  ] as const) {
    await filters.getByRole('button', { name: label }).click();
    await expect(filters.getByRole('button', { name: label })).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await rowNames(page)).length).toBe(count);
    const statuses = await page.locator('table.data-table tbody tr td:nth-child(6)').allTextContents();
    expect(new Set(statuses)).toEqual(new Set([label]));
  }
  await filters.getByRole('button', { name: 'All' }).click();
  await expect.poll(async () => (await rowNames(page)).length).toBe(55);
});

test('a contact links to its organization and its deals, and back', async ({ page, request }) => {
  const deals = await (await request.get('/api/deals')).json();
  const deal = deals.find((item: { contact_id: number | null; organization_id: number | null }) => item.contact_id && item.organization_id);
  const contact = await (await request.get(`/api/contacts/${deal.contact_id}`)).json();

  await page.goto('/contacts');
  await page.getByRole('searchbox', { name: 'Search contacts' }).fill(contact.email);
  await page.getByRole('link', { name: contact.name, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(contact.name);

  const dealsPanel = page.getByRole('region', { name: 'Deals' });
  await expect(dealsPanel.getByRole('link', { name: deal.name })).toBeVisible();
  if (contact.organization) {
    await page.getByRole('region', { name: 'Details' }).getByRole('link', { name: contact.organization.name }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(contact.organization.name);
    await expect(page.getByRole('region', { name: 'Contacts' }).getByRole('link', { name: contact.name })).toBeVisible();
    await page.goBack();
  }
  await dealsPanel.getByRole('link', { name: deal.name }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(deal.name);
  const details = page.getByRole('region', { name: 'Details' });
  await expect(details.getByRole('link', { name: contact.name })).toBeVisible();
  await expect(details.getByRole('link', { name: deal.organization_name })).toBeVisible();
});
