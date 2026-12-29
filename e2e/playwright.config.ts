import { defineConfig } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The end-to-end run starts its own backend and frontend on ports of their own, so a running
// `npm run dev` is not disturbed, and it uses its own database file (spec 4.13). It signs in
// against a stand-in for Supabase Auth on this computer, never against Supabase.
const here = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.resolve(here, '..');
export const API_PORT = 8010;
export const WEB_PORT = 5180;
export const AUTH_PORT = 8030;
export const TEST_DB_PATH = path.join(repoRoot, 'e2e', '.tmp', 'test.db');

// The team's time zone. The tests and the browser use it too, so they all agree on what today is.
const TIMEZONE = 'America/New_York';
process.env.TZ = TIMEZONE;

// Obviously made up: the stand-in checks only how it starts.
export const PUBLISHABLE_KEY = 'sb_publishable_made_up_for_the_tests';

/** 127.0.0.1 and not localhost: a token names the address that issued it, and the app compares. */
export const authUrl = (port: number) => `http://127.0.0.1:${port}`;

/** An address that answers once the stand-in is up. */
export const authReadyUrl = (port: number) => `${authUrl(port)}/auth/v1/.well-known/jwks.json`;

export const AUTH_COMMAND = 'uv run --directory backend python -m tests.fake_auth';
export const WEB_COMMAND = 'npm run dev --workspace frontend';
export const apiCommand = (port: number) => `uv run uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port ${port}`;

/**
 * Every setting the servers read, so nothing in the shell can change a test. The settings the tests
 * don't use are empty, which counts as not set.
 */
export function serverEnv({ apiPort, webPort, dbPath, authPort = AUTH_PORT }: { apiPort: number; webPort: number; dbPath: string; authPort?: number }) {
  return {
    ACCOUNTABLE_DB_PATH: dbPath,
    ACCOUNTABLE_API_PORT: String(apiPort),
    ACCOUNTABLE_WEB_PORT: String(webPort),
    ACCOUNTABLE_FAKE_AUTH_PORT: String(authPort),
    ACCOUNTABLE_TIMEZONE: TIMEZONE,
    SUPABASE_URL: authUrl(authPort),
    SUPABASE_PUBLISHABLE_KEY: PUBLISHABLE_KEY,
    DATABASE_URL: '',
    PORT: '',
    RENDER_EXTERNAL_HOSTNAME: '',
  };
}

const env = serverEnv({ apiPort: API_PORT, webPort: WEB_PORT, dbPath: TEST_DB_PATH });

export default defineConfig({
  testDir: './tests',
  outputDir: './.tmp/test-results',
  // One shared test database, so the tests run one at a time.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 5_000 },
  // The HTML report of the last run; open it with `npx playwright show-report e2e/.tmp/playwright-report`.
  reporter: [['list'], ['html', { outputFolder: './.tmp/playwright-report', open: 'never' }]],
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    channel: 'chrome',
    viewport: { width: 1280, height: 800 },
    timezoneId: TIMEZONE,
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      name: 'auth',
      command: AUTH_COMMAND,
      cwd: repoRoot,
      env,
      url: authReadyUrl(AUTH_PORT),
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      name: 'api',
      command: apiCommand(API_PORT),
      cwd: repoRoot,
      env,
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      name: 'web',
      command: WEB_COMMAND,
      cwd: repoRoot,
      env,
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
  ],
});
