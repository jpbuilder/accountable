// Shared fixtures for the end-to-end tests (plan 4.3).
//
// - Every test starts signed in as Jane Smith, one of the two invented people that the stand-in for
//   Supabase Auth knows (spec 4.13). `test.use({ signedInAs: null })` starts signed out.
// - Every test fails on any console error and on any request to a host other than localhost.
// - Before each test the test database (e2e/.tmp/test.db) is rebuilt with the sample data, so each
//   test starts from the same place. The real data/accountable.db is never touched.
// - startServers() starts a separate backend and frontend, for the tests that stop and restart them.

import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {
  API_PORT,
  AUTH_PORT,
  PUBLISHABLE_KEY,
  TEST_DB_PATH,
  WEB_COMMAND,
  WEB_PORT,
  apiCommand,
  authUrl,
  repoRoot,
  serverEnv,
} from './playwright.config';

export { repoRoot };

// The servers that some tests start for themselves.
export const RESTART_PORTS = { apiPort: 8020, webPort: 5190 };
export const BUILT_APP_PORT = 8040;
const isWindows = process.platform === 'win32';

/** Rebuild a database with the sample data, using the same command as `npm run seed -- --yes`. */
export function seed(dbPath: string = TEST_DB_PATH, profile: 'default' | 'large' = 'default') {
  mkdirSync(path.dirname(dbPath), { recursive: true });
  const result = spawnSync('uv', ['run', '--directory', 'backend', 'python', '-m', 'app.crm.seed', '--yes', '--profile', profile], {
    cwd: repoRoot,
    env: { ...process.env, ...serverEnv({ apiPort: API_PORT, webPort: WEB_PORT, dbPath }) },
    encoding: 'utf8',
    shell: isWindows,
  });
  if (result.status !== 0) throw new Error(`The seed command failed: ${result.stderr || result.stdout}`);
}

/** The two people the stand-in signs in, and the names Accountable gives them. */
export const JANE = { email: 'jane.smith@example.com', name: 'Jane Smith' };
export const SAM = { email: 'sam.lee@example.com', name: 'Sam Lee' };
export type TestPerson = typeof JANE;

/** Their password, read from the stand-in, which is the one place that has it. */
export function testPassword(): string {
  const source = readFileSync(path.join(repoRoot, 'backend', 'tests', 'fake_auth.py'), 'utf8');
  const found = /^PASSWORD = "(.+)"$/m.exec(source);
  if (!found) throw new Error('backend/tests/fake_auth.py has no PASSWORD');
  return found[1];
}

/** A new session from the stand-in, as the sign-in form gets one. */
async function newSession(person: TestPerson): Promise<{ access_token: string }> {
  const response = await fetch(`${authUrl(AUTH_PORT)}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: person.email, password: testPassword() }),
  });
  if (!response.ok) throw new Error(`The stand-in for Supabase Auth answered ${response.status}`);
  return response.json();
}

/** What a browser that is already signed in has kept, for each address a test opens. */
async function signedInState(person: TestPerson) {
  const value = JSON.stringify(await newSession(person));
  const origins = [WEB_PORT, RESTART_PORTS.webPort].map((port) => ({
    origin: `http://localhost:${port}`,
    localStorage: [{ name: 'accountable-session', value }],
  }));
  return { cookies: [], origins };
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
  /** Hold another page to the same rules as the test's own. */
  watch: (page: Page) => void;
}

interface Fixtures {
  /** Who the test starts signed in as, or null to start signed out. */
  signedInAs: TestPerson | null;
  guards: Guards;
  freshData: void;
  /** A second browser, with Sam Lee signed in. */
  samPage: Page;
}

export const test = base.extend<Fixtures>({
  signedInAs: [JANE, { option: true }],
  storageState: async ({ signedInAs }, use) => {
    await use(signedInAs ? await signedInState(signedInAs) : undefined);
  },
  // For reading and changing records without the page. The page itself never gets this header, so
  // the tests still prove that the app sends its own token.
  request: async ({ playwright, baseURL, signedInAs }, use) => {
    const extraHTTPHeaders: Record<string, string> = {};
    if (signedInAs) extraHTTPHeaders.Authorization = `Bearer ${(await newSession(signedInAs)).access_token}`;
    const context = await playwright.request.newContext({ baseURL, extraHTTPHeaders, storageState: undefined });
    await use(context);
    await context.dispose();
  },
  samPage: async ({ browser, guards }, use) => {
    const context = await browser.newContext({ storageState: await signedInState(SAM) });
    const page = await context.newPage();
    guards.watch(page);
    await use(page);
    await context.close();
  },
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
      const watch = (watched: Page) => {
        watched.on('console', (message) => {
          if (message.type() === 'error') errors.push(message.text());
        });
        watched.on('pageerror', (error) => errors.push(`Uncaught: ${error.message}`));
        watched.on('request', (request) => {
          if (!isLocalUrl(request.url())) offHost.push(request.url());
        });
      };
      watch(page);
      await use({ allowConsoleErrors: (pattern) => allowed.push(pattern), watch });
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

/** The user menu's button. Its name is what a screen reader hears, such as "Jane Smith, menu". */
export function userMenuButton(page: Page): Locator {
  return page.getByRole('banner').getByRole('button', { name: `${JANE.name}, menu`, exact: true });
}

/** The user menu's open panel, found as a screen reader finds it: from the button that controls it. */
export async function userMenuPanel(page: Page): Promise<Locator> {
  const button = userMenuButton(page);
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  return page.locator(`[id="${await button.getAttribute('aria-controls')}"]`);
}

export async function openUserMenu(page: Page): Promise<Locator> {
  await userMenuButton(page).click();
  const panel = await userMenuPanel(page);
  await expect(panel).toBeVisible();
  return panel;
}

/** All the text in the page's live regions, for screen reader announcements. */
export async function liveText(page: Page): Promise<string> {
  return (await page.locator('[aria-live]').allTextContents()).join(' | ');
}

/** The names of the rows in a table, once it has loaded, from its first column's links. */
export async function rowNames(page: Page): Promise<string[]> {
  await page.locator('table.data-table').waitFor();
  return page.locator('table.data-table tbody tr td:first-child a').allTextContents();
}

/** The names of the cards in one column, once the board has loaded. */
export async function columnNames(page: Page, stageLabel: string): Promise<string[]> {
  const column = page.getByRole('list', { name: `${stageLabel} deals` });
  await column.waitFor();
  return column.locator('li.card a').allTextContents();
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

function startProcess(command: string, env: Record<string, string>): ChildProcess {
  return spawn(command, { cwd: repoRoot, env: { ...process.env, ...env }, shell: true, detached: !isWindows, stdio: 'ignore' });
}

/** Start a backend and a frontend of their own, on their own ports and database. */
export async function startServers({ apiPort, webPort, dbPath }: { apiPort: number; webPort: number; dbPath: string }): Promise<Servers> {
  const env = serverEnv({ apiPort, webPort, dbPath });
  const api = startProcess(apiCommand(apiPort), env);
  const web = startProcess(WEB_COMMAND, env);
  const stop = async () => {
    await Promise.all([stopTree(api), stopTree(web)]);
  };
  try {
    await waitFor(`http://127.0.0.1:${apiPort}/api/health`);
    await waitFor(`http://localhost:${webPort}/`);
  } catch (error) {
    await stop();
    throw error;
  }
  return { baseURL: `http://localhost:${webPort}`, stop };
}

const BUILT_FILES = path.join(repoRoot, 'e2e', '.tmp', 'dist');

// `npm start` opens only Postgres, so this runs the same app on a test database.
const SERVE_BUILT_APP = `
import sys
from pathlib import Path
import uvicorn
from app.db import make_engine
from app.serve import build_app
from app.settings import read_settings
app = build_app(read_settings(), make_engine(), files=Path(sys.argv[1]))
uvicorn.run(app, host="127.0.0.1", port=int(sys.argv[2]), log_level="warning")
`;

/** Build the frontend as `npm run build` does, then serve it with FastAPI as Render does. */
export async function startBuiltApp(dbPath: string): Promise<Servers> {
  const env = { ...process.env, ...serverEnv({ apiPort: BUILT_APP_PORT, webPort: BUILT_APP_PORT, dbPath }), NODE_ENV: 'production' };
  // Into a folder of its own, so the frontend/dist that `npm start` serves is left alone.
  const build = spawnSync('npm', ['run', 'build', '--', '--outDir', BUILT_FILES, '--emptyOutDir'], {
    cwd: repoRoot,
    env,
    encoding: 'utf8',
    shell: isWindows,
  });
  if (build.status !== 0) throw new Error(`The build failed: ${build.stderr || build.stdout}`);
  const server = spawn('uv', ['run', '--directory', 'backend', 'python', '-c', SERVE_BUILT_APP, BUILT_FILES, String(BUILT_APP_PORT)], {
    cwd: repoRoot,
    env,
    detached: !isWindows,
    stdio: 'ignore',
  });
  const stop = () => stopTree(server);
  try {
    await waitFor(`http://127.0.0.1:${BUILT_APP_PORT}/api/health`);
  } catch (error) {
    await stop();
    throw error;
  }
  return { baseURL: `http://localhost:${BUILT_APP_PORT}`, stop };
}
