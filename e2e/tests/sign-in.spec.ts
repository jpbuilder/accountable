// Criterion 10 (R26): nobody sees anything without signing in, and signing in opens the page asked
// for. Signing out, and Back after it, join this file with the user menu's Sign out button.
import { type Page } from '@playwright/test';
import { JANE, expect, rowNames, test, testPassword } from '../fixtures';

test.use({ signedInAs: null });

const PAGES = ['/', '/dashboard', '/organizations', '/organizations/1', '/contacts', '/contacts/1', '/deals', '/deals/1', '/pipeline', '/no-such-page'];

async function signIn(page: Page, email: string, password: string) {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

function signInHeading(page: Page) {
  return page.getByRole('heading', { level: 1, name: 'Sign in' });
}

test('signed out, every page shows the sign-in screen and asks for no records', async ({ page, request }) => {
  const asked: string[] = [];
  page.on('request', (sent) => {
    if (new URL(sent.url()).pathname.startsWith('/api/')) asked.push(sent.url());
  });
  for (const path of PAGES) {
    await page.goto(path);
    await expect(signInHeading(page)).toBeVisible();
    await expect(page.getByLabel('Email')).toBeFocused();
    await expect(page.getByRole('navigation')).toHaveCount(0);
    await expect(page.getByRole('table')).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe(path);
  }
  expect(asked).toEqual([]);
  expect((await request.get('/api/deals')).status()).toBe(401);
});

test('a wrong password and an unknown email get the same message', async ({ page, guards }) => {
  // Chrome logs the refusal itself.
  guards.allowConsoleErrors(/status of 400/);
  await page.goto('/deals');
  for (const [email, password] of [
    [JANE.email, 'not-the-password'],
    ['nobody@example.com', testPassword()],
  ]) {
    await signIn(page, email, password);
    await expect(page.getByRole('alert')).toHaveText('Wrong email or password.');
    await expect(page.getByLabel('Email')).toHaveValue(email);
    await expect(page.getByLabel('Password')).toHaveValue('');
    await expect(page.getByLabel('Password')).toBeFocused();
    // The next try has to show the message again.
    await page.reload();
    await expect(signInHeading(page)).toBeVisible();
  }
});

test('signing in opens the page asked for, and a reload stays signed in', async ({ page, guards }) => {
  await page.goto('/organizations');
  await signIn(page, JANE.email, testPassword());
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Organizations');
  await expect(page).toHaveURL(/\/organizations$/);
  await expect.poll(async () => (await rowNames(page)).length).toBe(20);

  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Organizations');
  await expect.poll(async () => (await rowNames(page)).length).toBe(20);

  // Another tab of the same browser is signed in too.
  const tab = await page.context().newPage();
  guards.watch(tab);
  await tab.goto('/deals');
  await expect(tab.getByRole('heading', { level: 1 })).toHaveText('Deals');
});

test('signing in at / opens the Dashboard', async ({ page }) => {
  await page.goto('/');
  await signIn(page, JANE.email, testPassword());
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('region', { name: 'Key figures' })).toContainText('$');
});
