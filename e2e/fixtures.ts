// Shared fixtures for the end-to-end tests (plan 4.3).
//
// - Every test fails on any console error and on any request to a host other than localhost.
// - Before each test the test database (e2e/.tmp/test.db) is rebuilt with the sample data, so each
//   test starts from the same place. The real data/accountable.db is never touched.
// - startServers() starts a separate backend and frontend, for the tests that stop and restart them.

import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.resolve(here, '..');
export const TEST_DB_PATH = path.join(repoRoot, 'e2e', '.tmp', 'test.db');
const isWindows = process.platform === 'win32';

/** Rebuild a database with the sample data, using the same command as `npm run seed -- --yes`. */
export function seed(dbPath: string = TEST_DB_PATH, profile: 'default' | 'large' = 'default') {
  mkdirSync(path.dirname(dbPath), { recursive: true });
  const result = spawnSync('uv', ['run', '--directory', 'backend', 'python', '-m', 'app.crm.seed', '--yes', '--profile', profile], {
    cwd: repoRoot,
    env: { ...process.env, ACCOUNTABLE_DB_PATH: dbPath },
    encoding: 'utf8',
    shell: isWindows,
  });
  if (result.status !== 0) throw new Error(`The seed command failed: ${result.stderr || result.stdout}`);
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function isLocalUrl(url: string): boolean {
  if (url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('about:')) return true;
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname);
  } catch {
    return false;
  }
}

interface Guards {
  /** Console errors a test expects, such as a 404 for a record it deleted. */
  allowConsoleErrors: (pattern: RegExp) => void;
}

export const test = base.extend<{ guards: Guards; freshData: void }>({
  freshData: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      seed();
      await use();
    },
    { auto: true },
  ],
  guards: [
    async ({ page }, use) => {
      const errors: string[] = [];
      const offHost: string[] = [];
      const allowed: RegExp[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      page.on('pageerror', (error) => errors.push(`Uncaught: ${error.message}`));
      page.on('request', (request) => {
        if (!isLocalUrl(request.url())) offHost.push(request.url());
      });
      await use({ allowConsoleErrors: (pattern) => allowed.push(pattern) });
      const unexpected = errors.filter((text) => !allowed.some((pattern) => pattern.test(text)));
      expect(unexpected, 'console errors').toEqual([]);
      expect(offHost, 'requests to other hosts').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Press Tab until the locator has focus, so a test can reach a control by keyboard alone. */
export async function tabTo(page: Page, target: Locator, limit = 600) {
  for (let i = 0; i < limit; i += 1) {
    if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error('Tab never reached the control');
}

/** All the text in the page's live regions, for screen reader announcements. */
export async function liveText(page: Page): Promise<string> {
  return (await page.locator('[aria-live]').allTextContents()).join(' | ');
}

/** The names of the rows in a table, from its first column's links. */
export async function rowNames(page: Page): Promise<string[]> {
  return page.locator('table.data-table tbody tr td:first-child a').allTextContents();
}

/** A card's column on the board, as the names in each column. */
export async function columnNames(page: Page, stageLabel: string): Promise<string[]> {
  return page.getByRole('list', { name: `${stageLabel} deals` }).locator('li.card a').allTextContents();
}

/** Drag with the mouse in small steps, as a person would, so dnd-kit sees the movement. */
export async function drag(page: Page, from: Locator, to: { x: number; y: number }) {
  const box = (await from.boundingBox())!;
  const start = { x: box.x + box.width / 2, y: box.y + Math.min(40, box.height / 2) };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 8, start.y + 8, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 20 });
  await page.mouse.move(to.x, to.y + 1, { steps: 2 });
  await page.mouse.up();
}

export interface Servers {
  baseURL: string;
  stop: () => Promise<void>;
}

function stopTree(child: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.pid === undefined) return resolve();
    child.once('exit', () => resolve());
    if (isWindows) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']);
    else {
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        resolve();
      }
    }
  });
}

async function waitFor(url: string, timeoutMs = 60_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`${url} did not start`);
}

/** Start a backend and a frontend of their own, on their own ports and database. */
export async function startServers({ apiPort, webPort, dbPath }: { apiPort: number; webPort: number; dbPath: string }): Promise<Servers> {
  const env = {
    ...process.env,
    ACCOUNTABLE_DB_PATH: dbPath,
    ACCOUNTABLE_API_PORT: String(apiPort),
    ACCOUNTABLE_WEB_PORT: String(webPort),
  };
  const options = { cwd: repoRoot, env, shell: true, detached: !isWindows, stdio: 'ignore' as const };
  const api = spawn(`uv run uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port ${apiPort}`, options);
  const web = spawn('npm run dev --workspace frontend', options);
  await waitFor(`http://127.0.0.1:${apiPort}/api/health`);
  await waitFor(`http://localhost:${webPort}/`);
  return {
    baseURL: `http://localhost:${webPort}`,
    stop: async () => {
      await Promise.all([stopTree(api), stopTree(web)]);
    },
  };
}
