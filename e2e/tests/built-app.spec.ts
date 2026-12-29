// Criterion 13 (R30, R32): the built frontend, served by FastAPI as on Render, on a test database.
import path from 'node:path';
import { JANE, expect, repoRoot, seed, startBuiltApp, test, testPassword, type Servers } from '../fixtures';

const DB = path.join(repoRoot, 'e2e', '.tmp', 'built-app.db');

test.use({ signedInAs: null });

let app: Servers | null = null;

test.afterEach(async () => {
  await app?.stop();
  app = null;
});

test('sign in, open a record by its address and make a change', async ({ page }) => {
  test.setTimeout(180_000);
  seed(DB);
  app = await startBuiltApp(DB);

  await page.goto(`${app.baseURL}/organizations/1`);
  await page.getByLabel('Email').fill(JANE.email);
  await page.getByLabel('Password').fill(testPassword());
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(`${app.baseURL}/organizations/1`);
  const heading = page.getByRole('heading', { level: 1 });
  await expect(page.getByRole('region', { name: 'Details' })).toContainText('Added by Sample data on');
  const name = (await heading.textContent())!;

  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const form = page.getByRole('dialog', { name: `Edit ${name}` });
  await form.getByLabel('Name').fill('Changed In The Built App');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toBeHidden();
  await page.reload();
  await expect(heading).toHaveText('Changed In The Built App');
  await expect(page.getByRole('region', { name: 'Details' })).toContainText(`Last changed by ${JANE.name} on`);

  // These are the built files, not Vite's development server.
  await expect(page.locator('script[src^="/assets/"]')).toHaveCount(1);
});
