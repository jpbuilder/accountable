// Criterion 2 (R18, R19): changes survive a refresh and a restart; the reset brings back the
// sample data. These tests start servers of their own, on their own ports and database.
import path from 'node:path';
import { type Page } from '@playwright/test';
import { RESTART_PORTS, expect, repoRoot, rowNames, seed, startServers, test, type Servers } from '../fixtures';

const DB = path.join(repoRoot, 'e2e', '.tmp', 'persistence.db');

let servers: Servers | null = null;

/** Leave the page first: Vite reloads an open page when it starts again, before the backend is up. */
async function stopServers(page: Page) {
  await page.goto('about:blank');
  await servers?.stop();
}

test.afterEach(async ({ page }) => {
  await stopServers(page);
  servers = null;
});

test('changes survive a refresh and a restart, and the reset brings back the sample data', async ({ page, request }) => {
  test.setTimeout(180_000);
  seed(DB);
  servers = await startServers({ ...RESTART_PORTS, dbPath: DB });
  await page.goto(`${servers.baseURL}/organizations`);
  await page.getByRole('button', { name: 'Add organization' }).click();
  await page.getByRole('dialog', { name: 'Add organization' }).getByLabel('Name').fill('Kept After Restart');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect.poll(async () => (await rowNames(page)).includes('Kept After Restart')).toBe(true);
  const firstDeal = (await (await request.get(`${servers.baseURL}/api/deals`)).json())[0];
  const renamed = await request.patch(`${servers.baseURL}/api/deals/${firstDeal.id}`, { data: { name: 'Renamed before restart' } });
  expect(renamed.ok()).toBe(true);

  await page.reload();
  await expect.poll(async () => (await rowNames(page)).includes('Kept After Restart')).toBe(true);

  // Stop both servers, start them again on the same database.
  await stopServers(page);
  servers = await startServers({ ...RESTART_PORTS, dbPath: DB });
  await page.goto(`${servers.baseURL}/organizations`);
  await expect.poll(async () => (await rowNames(page)).includes('Kept After Restart')).toBe(true);
  expect(await rowNames(page)).toHaveLength(21);
  await page.goto(`${servers.baseURL}/deals/${firstDeal.id}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Renamed before restart');

  // The reset command (npm run seed -- --yes) replaces everything with the sample data.
  seed(DB);
  await page.goto(`${servers.baseURL}/organizations`);
  await expect.poll(async () => (await rowNames(page)).length).toBe(20);
  expect(await rowNames(page)).not.toContain('Kept After Restart');
});

test('the end-to-end run leaves the real database alone', async () => {
  // The servers in playwright.config.ts and above all set ACCOUNTABLE_DB_PATH under e2e/.tmp.
  const { default: config } = await import('../playwright.config');
  const servers = Array.isArray(config.webServer) ? config.webServer : [config.webServer!];
  for (const server of servers) {
    expect(server.env?.ACCOUNTABLE_DB_PATH).toContain(path.join('e2e', '.tmp'));
  }
});
