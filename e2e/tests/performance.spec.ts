// R22: each screen, the five sections and the three detail pages, shows its main content within one
// second, with the sample data and with the large profile (500 deals, 1,000 contacts).
//
// The app runs in development mode (decision 13), so the first visit compiles the modules. The
// check loads the app once, then times each screen as a person opens it from the sidebar, and a
// full reload of each screen.
import { type Page } from '@playwright/test';
import { expect, seed, test } from '../fixtures';

const LIMIT_MS = 1000;

// Trace recording slows every step down; it is not part of the app's speed.
test.use({ trace: 'off' });

const SCREENS = [
  { label: 'Dashboard', path: '/dashboard', ready: (page: Page) => page.getByRole('region', { name: 'Key figures' }) },
  { label: 'Organizations', path: '/organizations', ready: (page: Page) => page.locator('table.data-table tbody tr').first() },
  { label: 'Contacts', path: '/contacts', ready: (page: Page) => page.locator('table.data-table tbody tr').first() },
  { label: 'Deals', path: '/deals', ready: (page: Page) => page.locator('table.data-table tbody tr').first() },
  { label: 'Pipeline', path: '/pipeline', ready: (page: Page) => page.locator('li.card').first() },
];

// The detail pages, opened from the first row of their list. The details panel is the main content.
const DETAILS = [
  { label: 'Organization detail', list: '/organizations' },
  { label: 'Contact detail', list: '/contacts' },
  { label: 'Deal detail', list: '/deals' },
];
const detailReady = (page: Page) => page.getByRole('heading', { level: 2, name: 'Details' });

async function timeScreens(page: Page) {
  const timings: Record<string, { open: number; reload: number }> = {};
  // Warm up: the first visit compiles the app in development mode.
  for (const screen of SCREENS) {
    await page.goto(screen.path);
    await expect(screen.ready(page)).toBeVisible({ timeout: 15_000 });
  }
  await page.goto('/organizations/1');
  for (const screen of SCREENS) {
    const link = page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: screen.label });
    // waitFor() checks on every frame; expect().toBeVisible() backs off between checks, which
    // would add up to half a second to the time measured.
    let started = Date.now();
    await link.click();
    await screen.ready(page).waitFor({ state: 'visible', timeout: 10_000 });
    const open = Date.now() - started;
    started = Date.now();
    await page.reload();
    await screen.ready(page).waitFor({ state: 'visible', timeout: 10_000 });
    const reload = Date.now() - started;
    timings[screen.label] = { open, reload };
    // Go somewhere else, so the next click opens a fresh screen.
    await page.goto('/organizations/1');
  }
  for (const detail of DETAILS) {
    await page.goto(detail.list);
    const firstLink = page.locator('table.data-table tbody tr td:first-child a').first();
    await firstLink.waitFor({ state: 'visible', timeout: 10_000 });
    let started = Date.now();
    await firstLink.click();
    await detailReady(page).waitFor({ state: 'visible', timeout: 10_000 });
    const open = Date.now() - started;
    started = Date.now();
    await page.reload();
    await detailReady(page).waitFor({ state: 'visible', timeout: 10_000 });
    const reload = Date.now() - started;
    timings[detail.label] = { open, reload };
  }
  return timings;
}

test('each screen shows its main content within one second on the sample data', async ({ page }, info) => {
  test.setTimeout(120_000);
  const timings = await timeScreens(page);
  await info.attach('timings', { body: JSON.stringify(timings, null, 2), contentType: 'application/json' });
  console.log('Sample data timings (ms):', JSON.stringify(timings));
  for (const [screen, { open, reload }] of Object.entries(timings)) {
    expect(open, `${screen} opened from the sidebar`).toBeLessThan(LIMIT_MS);
    expect(reload, `${screen} reloaded`).toBeLessThan(LIMIT_MS);
  }
});

test('the same with 500 deals and 1,000 contacts', async ({ page, request }, info) => {
  test.setTimeout(180_000);
  seed(undefined, 'large');
  expect(await (await request.get('/api/deals')).json()).toHaveLength(500);
  expect(await (await request.get('/api/contacts')).json()).toHaveLength(1000);
  const timings = await timeScreens(page);
  await info.attach('timings', { body: JSON.stringify(timings, null, 2), contentType: 'application/json' });
  console.log('Large profile timings (ms):', JSON.stringify(timings));
  for (const [screen, { open, reload }] of Object.entries(timings)) {
    expect(open, `${screen} opened from the sidebar`).toBeLessThan(LIMIT_MS);
    expect(reload, `${screen} reloaded`).toBeLessThan(LIMIT_MS);
  }
});
