import { defineConfig } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The end-to-end run starts its own backend and frontend on ports of their own, so a running
// `npm run dev` is not disturbed, and it uses its own database file (spec 4.13).
const here = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.resolve(here, '..');
export const API_PORT = 8010;
export const WEB_PORT = 5180;
export const TEST_DB_PATH = path.join(repoRoot, 'e2e', '.tmp', 'test.db');

const serverEnv = {
  ACCOUNTABLE_DB_PATH: TEST_DB_PATH,
  ACCOUNTABLE_API_PORT: String(API_PORT),
  ACCOUNTABLE_WEB_PORT: String(WEB_PORT),
};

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
  // The HTML report is what CI uploads when a run fails; open it with `npx playwright show-report e2e/.tmp/playwright-report`.
  reporter: [['list'], ['html', { outputFolder: './.tmp/playwright-report', open: 'never' }]],
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    channel: 'chrome',
    viewport: { width: 1280, height: 800 },
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      name: 'api',
      command: `uv run uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port ${API_PORT}`,
      cwd: repoRoot,
      env: serverEnv,
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      name: 'web',
      command: 'npm run dev --workspace frontend',
      cwd: repoRoot,
      env: serverEnv,
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
  ],
});
