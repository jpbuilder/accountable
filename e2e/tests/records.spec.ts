// Criterion 2 (R4 to R8): add, search, sort, edit and delete organizations, contacts and deals.
// Delete asks first and says what happens to linked records. Changes survive a reload.
import { type Page } from '@playwright/test';
import { expect, rowNames, test } from '../fixtures';

async function search(page: Page, label: string, text: string) {
  await page.getByRole('searchbox', { name: label }).fill(text);
}

async function expectSorted(page: Page, header: string, direction: 'ascending' | 'descending') {
  await expect(page.getByRole('columnheader', { name: new RegExp(`^${header}`) })).toHaveAttribute('aria-sort', direction);
}

async function confirmDelete(page: Page, name: string, impact: string | RegExp) {
  await page.getByRole('button', { name: `Delete ${name}`, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: `Delete ${name}?` });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(impact);
  // Cancel has focus, and nothing is deleted until Delete is pressed.
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: `Delete ${name}`, exact: true })).toBeVisible();
  await page.getByRole('button', { name: `Delete ${name}`, exact: true }).click();
  await page.getByRole('dialog', { name: `Delete ${name}?` }).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
}

test('organizations: add, search, sort, edit and delete', async ({ page }) => {
  await page.goto('/organizations');
  await expectSorted(page, 'Name', 'ascending');

  await page.getByRole('button', { name: 'Add organization' }).click();
  const form = page.getByRole('dialog', { name: 'Add organization' });
  await form.getByLabel('Name').fill('  Zephyr Test Works ');
  await form.getByLabel('Industry').fill('Software');
  await form.getByLabel('Website').fill('zephyr.example');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toBeHidden();

  await search(page, 'Search organizations', 'zephyr');
  await expect.poll(() => rowNames(page)).toEqual(['Zephyr Test Works']);
  await search(page, 'Search organizations', '');
  await expect.poll(async () => (await rowNames(page)).length).toBe(21);

  // Sort: the first click on the active heading reverses it; another heading sorts ascending first.
  await page.getByRole('button', { name: /^Name/ }).click();
  await expectSorted(page, 'Name', 'descending');
  await expect.poll(async () => (await rowNames(page))[0]).toBe('Zephyr Test Works');
  await page.getByRole('button', { name: /^Deals/ }).click();
  await expectSorted(page, 'Deals', 'ascending');
  await expect(page.getByRole('columnheader', { name: /^Name/ })).toHaveAttribute('aria-sort', 'none');

  await page.getByRole('button', { name: 'Edit Zephyr Test Works' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit Zephyr Test Works' });
  await expect(edit.getByLabel('Industry')).toHaveValue('Software');
  await edit.getByLabel('Industry').fill('Manufacturing');
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(edit).toBeHidden();

  await page.reload();
  await search(page, 'Search organizations', 'zephyr');
  await expect(page.getByRole('row', { name: /Zephyr Test Works/ })).toContainText('Manufacturing');

  await confirmDelete(page, 'Zephyr Test Works', 'It has no contacts or deals.');
  await expect.poll(() => rowNames(page)).toEqual([]);
  await page.reload();
  await expect(page.getByText('No organizations match this search.')).toBeVisible();
});

test('deleting an organization says what happens to its contacts and deals', async ({ page, request }) => {
  await page.goto('/organizations');
  const name = (await rowNames(page))[0];
  const id = (await page.getByRole('link', { name, exact: true }).getAttribute('href'))!.split('/').pop();
  const impact = await (await request.get(`/api/organizations/${id}/delete-impact`)).json();
  const contacts = `${impact.contacts} contact${impact.contacts === 1 ? '' : 's'}`;
  const deals = `${impact.deals} deal${impact.deals === 1 ? '' : 's'}`;
  await confirmDelete(page, name, `Its ${contacts} and ${deals} stay. They will no longer link to an organization.`);
  await expect.poll(async () => (await rowNames(page)).includes(name)).toBe(false);
  // Its contacts stay.
  const remaining = await (await request.get(`/api/contacts`)).json();
  expect(remaining).toHaveLength(55);
});

test('each Edit and Delete button names its record', async ({ page }) => {
  for (const path of ['/organizations', '/contacts', '/deals']) {
    await page.goto(path);
    await expect(page.locator('table.data-table tbody tr').first()).toBeVisible();
    const names = await rowNames(page);
    for (const name of names.slice(0, 5)) {
      await expect(page.getByRole('button', { name: `Edit ${name}`, exact: true }).first()).toBeVisible();
      await expect(page.getByRole('button', { name: `Delete ${name}`, exact: true }).first()).toBeVisible();
    }
  }
});

test('contacts: add, search, sort, edit and delete', async ({ page }) => {
  await page.goto('/contacts');
  await page.getByRole('button', { name: 'Add contact' }).click();
  const form = page.getByRole('dialog', { name: 'Add contact' });
  await expect(form.getByLabel('Status')).toHaveValue('lead');
  await form.getByLabel('Name').fill('Zora Testwell');
  await form.getByLabel('Email').fill('zora@tern.example');
  await form.getByLabel('Job title').fill('Buyer');
  await form.getByLabel('Organization').selectOption({ label: 'Tern Software' });
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toBeHidden();

  await search(page, 'Search contacts', 'zora@tern');
  await expect.poll(() => rowNames(page)).toEqual(['Zora Testwell']);
  const row = page.getByRole('row', { name: /Zora Testwell/ });
  await expect(row).toContainText('Tern Software');
  await expect(row).toContainText('Lead');
  await search(page, 'Search contacts', 'tern software');
  await expect.poll(async () => (await rowNames(page)).includes('Zora Testwell')).toBe(true);
  await search(page, 'Search contacts', '');

  await page.getByRole('button', { name: /^Status/ }).click();
  await expectSorted(page, 'Status', 'ascending');
  await page.getByRole('button', { name: /^Status/ }).click();
  await expectSorted(page, 'Status', 'descending');
  await expect(page.locator('table.data-table tbody tr').first()).toContainText('Customer');

  await page.getByRole('button', { name: 'Edit Zora Testwell' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit Zora Testwell' });
  await edit.getByLabel('Status').selectOption('qualified');
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(edit).toBeHidden();
  await page.reload();
  await search(page, 'Search contacts', 'zora');
  await expect(page.getByRole('row', { name: /Zora Testwell/ })).toContainText('Qualified');

  await confirmDelete(page, 'Zora Testwell', 'It has no activities. It is not the main contact on any deal.');
  await expect.poll(() => rowNames(page)).toEqual([]);
});

test('deals: add, search, sort, edit and delete; a deal added on the Deals page starts at New', async ({ page }) => {
  await page.goto('/deals');
  await expectSorted(page, 'Close date', 'ascending');
  await page.getByRole('button', { name: 'Add deal' }).click();
  const form = page.getByRole('dialog', { name: 'Add deal' });
  await expect(form.getByLabel('Stage')).toHaveValue('new');
  await form.getByLabel('Name').fill('Zeta rollout');
  await form.getByLabel('Value, USD').fill('12500');
  await form.getByLabel('Organization').selectOption({ label: 'Tern Software' });
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toBeHidden();

  await search(page, 'Search deals', 'zeta');
  await expect.poll(() => rowNames(page)).toEqual(['Zeta rollout']);
  const row = page.getByRole('row', { name: /Zeta rollout/ });
  await expect(row).toContainText('New');
  await expect(row).toContainText('$12,500');
  await expect(row).toContainText('10%');
  await expect(row).toContainText('$1,250');
  await search(page, 'Search deals', 'tern software');
  await expect.poll(async () => (await rowNames(page)).includes('Zeta rollout')).toBe(true);
  await search(page, 'Search deals', '');

  await page.getByRole('button', { name: /^Value/ }).click();
  await expectSorted(page, 'Value', 'ascending');
  const values = await page.locator('table.data-table tbody tr td:nth-child(5)').allTextContents();
  const cents = values.map((text) => Number(text.replace(/[$,]/g, '')));
  expect(cents).toEqual([...cents].sort((a, b) => a - b));

  await page.getByRole('button', { name: 'Edit Zeta rollout' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit Zeta rollout' });
  await edit.getByLabel('Value, USD').fill('20000');
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(edit).toBeHidden();
  await page.reload();
  await search(page, 'Search deals', 'zeta');
  await expect(page.getByRole('row', { name: /Zeta rollout/ })).toContainText('$20,000');

  await confirmDelete(page, 'Zeta rollout', 'It has no activities or stage changes. Only the deal is deleted.');
  await expect.poll(() => rowNames(page)).toEqual([]);
});

test('late deals show the Late marker in the deals table', async ({ page }) => {
  await page.goto('/deals');
  await expect(page.locator('table.data-table').getByText(/^Late, \d+ days?$/)).toHaveCount(4);
});

// Deleting from a detail page goes back to the list. The app must not ask for the deleted record
// again on the way: the 404 would be a console error, which fails the test (criterion 8).
for (const { path, list } of [
  { path: '/organizations/2', list: '/organizations' },
  { path: '/contacts/3', list: '/contacts' },
  { path: '/deals/5', list: '/deals' },
]) {
  test(`deleting from its detail page goes back to the list: ${path}`, async ({ page }) => {
    await page.goto(path);
    const name = (await page.getByRole('heading', { level: 1 }).textContent())!;
    await page.getByRole('main').getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByRole('dialog', { name: `Delete ${name}?` }).getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${list}$`));
    await expect(page.locator('table.data-table tbody tr').first()).toBeVisible();
    expect(await rowNames(page)).not.toContain(name);
  });
}
