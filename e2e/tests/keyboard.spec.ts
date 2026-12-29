// Criterion 8 (R21): one keyboard-only pass through every action. No mouse: Tab, Enter, Space,
// the arrow keys and typing.
import { JANE, columnNames, expect, rowNames, tabTo, test, testPassword, userMenuButton, userMenuPanel } from '../fixtures';

test('add, edit, delete, sort, search, filter, log an activity, mark a follow-up done, move a card, search from the top bar, choose a theme and sign out', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/organizations');

  // Add.
  await tabTo(page, page.getByRole('button', { name: 'Add organization' }));
  await page.keyboard.press('Enter');
  const add = page.getByRole('dialog', { name: 'Add organization' });
  await expect(add.getByLabel('Name')).toBeFocused();
  await page.keyboard.type('Keyboard Only Ltd');
  await page.keyboard.press('Enter');
  await expect(add).toBeHidden();
  await expect(page.getByRole('button', { name: 'Add organization' })).toBeFocused();

  // Search.
  await tabTo(page, page.getByRole('searchbox', { name: 'Search organizations' }));
  await page.keyboard.type('keyboard only');
  await expect.poll(() => rowNames(page)).toEqual(['Keyboard Only Ltd']);

  // Edit.
  await tabTo(page, page.getByRole('button', { name: 'Edit Keyboard Only Ltd' }));
  await page.keyboard.press('Enter');
  const edit = page.getByRole('dialog', { name: 'Edit Keyboard Only Ltd' });
  await tabTo(page, edit.getByLabel('Industry'));
  await page.keyboard.type('Retail');
  await tabTo(page, edit.getByRole('button', { name: 'Save' }));
  await page.keyboard.press('Enter');
  await expect(edit).toBeHidden();
  await expect(page.getByRole('row', { name: /Keyboard Only Ltd/ })).toContainText('Retail');

  // Delete: Cancel has focus, so Tab moves to Delete.
  await tabTo(page, page.getByRole('button', { name: 'Delete Keyboard Only Ltd' }));
  await page.keyboard.press('Enter');
  const confirm = page.getByRole('dialog', { name: 'Delete Keyboard Only Ltd?' });
  await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(confirm.getByRole('button', { name: 'Delete', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(confirm).toBeHidden();
  await expect.poll(() => rowNames(page)).toEqual([]);

  // Sort.
  await page.goto('/contacts');
  await tabTo(page, page.getByRole('button', { name: /^Job title/ }));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('columnheader', { name: /^Job title/ })).toHaveAttribute('aria-sort', 'ascending');

  // Filter.
  await tabTo(page, page.getByRole('group', { name: 'Filter by status' }).getByRole('button', { name: 'Customer' }));
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await rowNames(page)).length).toBe(30);

  // Open a contact and log an activity with a follow-up due tomorrow.
  const name = (await rowNames(page))[0];
  await tabTo(page, page.getByRole('link', { name, exact: true }));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
  await tabTo(page, page.getByRole('button', { name: 'Log activity' }));
  await page.keyboard.press('Enter');
  const log = page.getByRole('dialog', { name: 'Log activity' });
  await expect(log.getByLabel('Note')).toBeFocused();
  await page.keyboard.press('ArrowRight'); // Note -> Call
  await expect(log.getByLabel('Call')).toBeChecked();
  await tabTo(page, log.getByLabel('Description'));
  await page.keyboard.type('Keyboard follow-up call');
  await tabTo(page, log.getByLabel('Follow-up date'));
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  // Chrome's date field takes the digits in the order it shows them (month, day, year here).
  await page.keyboard.type(
    `${String(tomorrow.getMonth() + 1).padStart(2, '0')}${String(tomorrow.getDate()).padStart(2, '0')}${tomorrow.getFullYear()}`,
  );
  await tabTo(page, log.getByRole('button', { name: 'Save' }));
  await page.keyboard.press('Enter');
  await expect(log).toBeHidden();
  await expect(page.getByRole('list', { name: 'Timeline, newest first' }).locator('li').first()).toContainText('Keyboard follow-up call');

  // Mark the follow-up done on the Dashboard.
  await tabTo(page, page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Dashboard' }));
  await page.keyboard.press('Enter');
  const box = page.getByRole('checkbox', { name: 'Mark done: Keyboard follow-up call' });
  await tabTo(page, box);
  await page.keyboard.press('Space');
  await expect(page.getByRole('region', { name: 'Follow-ups' })).not.toContainText('Keyboard follow-up call');

  // Move a card.
  await tabTo(page, page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Pipeline' }));
  await page.keyboard.press('Enter');
  await expect(page.locator('li.card').first()).toBeVisible();
  const card = (await columnNames(page, 'New'))[0];
  await tabTo(page, page.getByRole('button', { name: `Move ${card}`, exact: true }));
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Space');
  await expect.poll(() => columnNames(page, 'Qualified')).toContain(card);

  // Search from the top bar.
  const search = page.getByRole('combobox', { name: 'Search Accountable' });
  await tabTo(page, search);
  await page.keyboard.type('tern soft');
  await expect(page.getByRole('option')).toHaveText(['Tern Software']);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tern Software');
  await expect(search).toBeFocused();

  // Choose a theme.
  await page.keyboard.press('Tab');
  await expect(userMenuButton(page)).toBeFocused();
  await page.keyboard.press('Enter');
  const menu = await userMenuPanel(page);
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowRight');
  await expect(menu.getByRole('radio', { name: 'Dark' })).toBeChecked();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  // Sign out, and sign in again.
  await page.keyboard.press('Tab');
  await expect(menu.getByRole('button', { name: 'Sign out' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in');
  await expect(page.getByLabel('Email')).toBeFocused();
  await page.keyboard.type(JANE.email);
  await page.keyboard.press('Tab');
  await page.keyboard.type(testPassword());
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tern Software');
});

test('the user menu opens, moves and closes from the keyboard', async ({ page }) => {
  await page.goto('/organizations');
  const button = userMenuButton(page);
  const themes = page.getByRole('group', { name: 'Theme' });
  const signOut = page.getByRole('button', { name: 'Sign out' });
  await expect(page.locator('table.data-table')).toBeVisible();
  await tabTo(page, button);
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('Enter');
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await expect(themes).toBeVisible();

  // Tab goes to the chosen theme, and the arrow keys go through all three and round.
  await page.keyboard.press('Tab');
  await expect(themes.getByRole('radio', { name: 'Light' })).toBeFocused();
  for (const [name, saved] of [
    ['Dark', 'dark'],
    ['System', 'system'],
    ['Light', 'light'],
  ]) {
    await page.keyboard.press('ArrowRight');
    await expect(themes.getByRole('radio', { name })).toBeFocused();
    await expect(themes.getByRole('radio', { name })).toBeChecked();
    expect(await page.evaluate(() => localStorage.getItem('accountable-theme'))).toBe(saved);
  }

  // Escape closes it from inside, and focus goes back to the button.
  await page.keyboard.press('Escape');
  await expect(themes).toBeHidden();
  await expect(button).toBeFocused();
  await expect(button).toHaveAttribute('aria-expanded', 'false');

  // Tabbing out at the end closes it, and focus goes on to the page.
  await page.keyboard.press('Space');
  await expect(themes).toBeVisible();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(signOut).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(themes).toBeHidden();
  await expect(page.getByRole('main').locator(':focus')).toHaveCount(1);

  // So does tabbing back out at the start.
  await page.keyboard.press('Shift+Tab');
  await expect(button).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(themes).toBeVisible();
  await page.keyboard.press('Shift+Tab');
  await expect(themes).toBeHidden();
  await expect(page.getByRole('combobox', { name: 'Search Accountable' })).toBeFocused();
});

test('focus is visible on every control', async ({ page }) => {
  await page.goto('/organizations');
  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press('Tab');
    const outline = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      const style = getComputedStyle(el);
      return { tag: el.tagName, width: style.outlineWidth, style: style.outlineStyle, color: style.outlineColor };
    });
    expect(outline.style, `${outline.tag} has a focus ring`).toBe('solid');
    expect(outline.width).toBe('3px');
  }
});
