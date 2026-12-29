// Criterion 12 (R31): the top bar's search finds and opens an organization, a contact and a deal
// by part of a name, in any case, by mouse and by keyboard.
import { type APIRequestContext, type Page } from '@playwright/test';
import { expect, rowNames, tabTo, test } from '../fixtures';

const FAILED = "Search didn't work. Try again.";
const MORE = 'More match. Type more to narrow the list.';

function searchBox(page: Page) {
  return page.getByRole('banner').getByRole('combobox', { name: 'Search Accountable' });
}

function results(page: Page) {
  return page.getByRole('listbox', { name: 'Search results' });
}

function group(page: Page, name: 'Organizations' | 'Contacts' | 'Deals') {
  return results(page).getByRole('group', { name, exact: true });
}

function message(page: Page) {
  return page.getByRole('banner').getByRole('status');
}

async function add(request: APIRequestContext, kind: string, data: object): Promise<number> {
  const response = await request.post(`/api/${kind}`, { data });
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()).id;
}

/** One of each kind with the same word in its name, which no sample record has. */
async function addQuillfeathers(request: APIRequestContext) {
  const organization = await add(request, 'organizations', { name: 'Old Quillfeather Works' });
  const contact = await add(request, 'contacts', { name: 'Zelda Quillfeather', organization_id: organization });
  const deal = await add(request, 'deals', { name: 'First Quillfeather order', organization_id: organization, stage: 'new', value_cents: 100_000 });
  // In the order the results show them.
  return [
    { group: 'Organizations', option: 'Old Quillfeather Works', name: 'Old Quillfeather Works', path: `/organizations/${organization}` },
    { group: 'Contacts', option: 'Zelda Quillfeather Old Quillfeather Works', name: 'Zelda Quillfeather', path: `/contacts/${contact}` },
    { group: 'Deals', option: 'First Quillfeather order Old Quillfeather Works', name: 'First Quillfeather order', path: `/deals/${deal}` },
  ] as const;
}

/** The record is open, and the search is ready for the next one. */
async function expectOpened(page: Page, record: { name: string; path: string }) {
  await expect(page).toHaveURL((url) => url.pathname === record.path);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(record.name);
  await expect(results(page)).toBeHidden();
  await expect(searchBox(page)).toHaveValue('');
}

test('find and open one of each by mouse, by part of a name in the wrong case', async ({ page, request }) => {
  const records = await addQuillfeathers(request);
  await page.goto('/dashboard');
  for (const record of records) {
    await searchBox(page).fill('qUILLFEATH');
    await expect(results(page).getByRole('option')).toHaveCount(3);
    await expect(message(page)).toHaveText('3 results.');
    await group(page, record.group).getByRole('option', { name: record.option, exact: true }).click();
    await expectOpened(page, record);
  }
});

test('find and open one of each by keyboard, by part of a name in the wrong case', async ({ page, request }) => {
  const records = await addQuillfeathers(request);
  await page.goto('/pipeline');
  await expect(page.locator('li.card').first()).toBeVisible();
  await tabTo(page, searchBox(page));
  for (const [index, record] of records.entries()) {
    await page.keyboard.type('qUILLFEATH');
    const options = results(page).getByRole('option');
    await expect(options).toHaveCount(3);
    // Nothing is highlighted yet, so Enter opens nothing.
    const before = page.url();
    await page.keyboard.press('Enter');
    await expect(results(page).getByRole('option', { selected: true })).toHaveCount(0);
    await expect(results(page)).toBeVisible();
    expect(page.url()).toBe(before);

    // Down goes through every group in turn.
    for (let at = 0; at <= index; at += 1) {
      await page.keyboard.press('ArrowDown');
      await expect(options.nth(at)).toHaveAttribute('aria-selected', 'true');
    }
    await page.keyboard.press('Enter');
    await expectOpened(page, record);
    // Focus stays in the box, so the next search can start straight away.
    await expect(searchBox(page)).toBeFocused();
  }
});

test('a name nobody has says No matches', async ({ page }) => {
  await page.goto('/dashboard');
  await searchBox(page).fill('no such name');
  await expect(message(page)).toHaveText('No matches.');
  await expect(message(page)).toBeInViewport();
  await expect(results(page)).toBeHidden();
});

test('a failed search says so, and Enter tries again', async ({ page, request, guards }) => {
  await addQuillfeathers(request);
  // Chrome logs the failure itself.
  guards.allowConsoleErrors(/status of 500/);
  await page.route('**/api/search?*', (route) => route.fulfill({ status: 500, json: { detail: 'Broken for this test' } }));
  await page.goto('/dashboard');
  await searchBox(page).fill('quillfeather');
  await expect(message(page)).toHaveText(FAILED);
  await expect(message(page)).toBeInViewport();

  await page.unroute('**/api/search?*');
  await searchBox(page).press('Enter');
  await expect(results(page).getByRole('option')).toHaveCount(3);
  await expect(message(page)).toHaveText('3 results.');
  await expect(searchBox(page)).toHaveValue('quillfeather');
});

test('more than five of a kind shows five and says that more match', async ({ page, request }) => {
  for (let i = 1; i <= 6; i += 1) await add(request, 'organizations', { name: `Vexillum Branch ${i}` });
  for (let i = 1; i <= 5; i += 1) await add(request, 'contacts', { name: `Vexillum Person ${i}` });
  await page.goto('/dashboard');
  await searchBox(page).fill('vexillum');
  await expect(group(page, 'Organizations').getByRole('option')).toHaveText([1, 2, 3, 4, 5].map((i) => `Vexillum Branch ${i}`));
  await expect(group(page, 'Organizations').getByText(MORE)).toBeVisible();
  // Exactly five is all of them, and a group with no match isn't shown.
  await expect(group(page, 'Contacts').getByRole('option')).toHaveCount(5);
  await expect(group(page, 'Contacts').getByText(MORE)).toHaveCount(0);
  await expect(group(page, 'Deals')).toHaveCount(0);

  await searchBox(page).fill('vexillum branch 6');
  await expect(results(page).getByRole('option')).toHaveText(['Vexillum Branch 6']);
  await expect(results(page).getByText(MORE)).toHaveCount(0);
});

test('an accented name is found in the wrong case', async ({ page, request }) => {
  const id = await add(request, 'organizations', { name: 'Élanvex Énergie' });
  await page.goto('/dashboard');
  // Accents matter, so this isn't the same name.
  await searchBox(page).fill('elanvex');
  await expect(message(page)).toHaveText('No matches.');
  await searchBox(page).fill('élanvex éNERGIE');
  await results(page).getByRole('option', { name: 'Élanvex Énergie', exact: true }).click();
  await expectOpened(page, { name: 'Élanvex Énergie', path: `/organizations/${id}` });
});

test('Escape closes the results and keeps the text', async ({ page, request }) => {
  await addQuillfeathers(request);
  await page.goto('/dashboard');
  await searchBox(page).fill('quillfeather');
  await expect(results(page)).toBeVisible();
  await searchBox(page).press('Escape');
  await expect(results(page)).toBeHidden();
  await expect(searchBox(page)).toHaveValue('quillfeather');
  await expect(searchBox(page)).toBeFocused();
  // An arrow key opens them again.
  await searchBox(page).press('ArrowDown');
  await expect(results(page).getByRole('option')).toHaveCount(3);
});

test('the search above a table and the top bar’s search don’t affect each other', async ({ page, request }) => {
  await addQuillfeathers(request);
  await page.goto('/organizations');
  const tableBox = page.getByRole('searchbox', { name: 'Search organizations' });
  await tableBox.fill('tern software');
  await expect.poll(() => rowNames(page)).toEqual(['Tern Software']);
  await expect(page).toHaveURL(/q=tern/);
  await expect(searchBox(page)).toHaveValue('');
  await expect(results(page)).toBeHidden();

  const address = page.url();
  await searchBox(page).fill('quillfeather');
  await expect(results(page).getByRole('option')).toHaveCount(3);
  await expect(tableBox).toHaveValue('tern software');
  expect(await rowNames(page)).toEqual(['Tern Software']);
  expect(page.url()).toBe(address);

  // Changing the table's search leaves the text in the top bar.
  await tableBox.fill('');
  await expect.poll(async () => (await rowNames(page)).length).toBe(21);
  await expect(searchBox(page)).toHaveValue('quillfeather');
});
