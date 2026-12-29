// Criterion 9 (R25, spec 4.8 and 4.13): the theme, chosen in the user menu. Light is the default and
// looks as it did before dark mode; Dark turns every part of the page dark at once; System follows
// the device. The choice is kept after a reload, on another section and after signing out.
//
// Colours are checked as computed styles, not pixels, so the check is exact on Mac and Linux.
import { type Page } from '@playwright/test';
import { JANE, expect, openUserMenu, tabTo, test, testPassword, userMenuButton, userMenuPanel } from '../fixtures';

interface Probe {
  selector: string;
  property: string;
  pseudo?: string;
}

/** The computed value of each probe, from the first element that matches its selector. */
async function readColours(page: Page, probes: Record<string, Probe>): Promise<Record<string, string>> {
  return page.evaluate((all) => {
    const result: Record<string, string> = {};
    for (const [name, probe] of Object.entries(all)) {
      const element = document.querySelector(probe.selector);
      result[name] = element ? getComputedStyle(element, probe.pseudo).getPropertyValue(probe.property) : 'missing';
    }
    return result;
  }, probes);
}

const bg = (selector: string): Probe => ({ selector, property: 'background-color' });
const fg = (selector: string): Probe => ({ selector, property: 'color' });

const SHELL: Record<string, Probe> = {
  page: bg('body'),
  bodyText: fg('body'),
  sidebar: bg('.side'),
  currentLinkFill: bg('.nav a[aria-current="page"]'),
  currentLinkText: fg('.nav a[aria-current="page"]'),
};

const DASHBOARD: Record<string, Probe> = {
  ...SHELL,
  panel: bg('.panel'),
  accent: fg('.accent'),
  chartLine: { selector: '.recharts-line-curve', property: 'stroke' },
  chartDot: { selector: '.recharts-line-dot', property: 'fill' },
  chartBar: { selector: '.recharts-bar-rectangle path', property: 'fill' },
  gridline: { selector: '.recharts-cartesian-grid-horizontal line', property: 'stroke' },
  axisText: { selector: '.recharts-cartesian-axis-tick-value', property: 'fill' },
  stackNew: bg('.stack span:first-child'),
  funnelWon: bg('.fun:last-child .bar'),
};

const PIPELINE: Record<string, Probe> = {
  ...SHELL,
  lane: bg('.lane-cards'),
  card: bg('.card'),
  cardLate: fg('.card .late'),
  pillNew: bg('.pill-new'),
  pillQualified: bg('.pill-qualified'),
  pillProposal: bg('.pill-proposal'),
  pillNegotiation: bg('.pill-negotiation'),
  pillNegotiationText: fg('.pill-negotiation'),
  pillWon: bg('.pill-won'),
  pillWonText: fg('.pill-won'),
  pillLost: bg('.pill-lost'),
  pillLostText: fg('.pill-lost'),
  addInLane: bg('.add-in-lane'),
};

const DEALS: Record<string, Probe> = {
  ...SHELL,
  table: bg('.table-panel'),
  filterChosenFill: bg('.filter-tabs button[aria-pressed="true"]'),
  filterChosenText: fg('.filter-tabs button[aria-pressed="true"]'),
  latePillFill: bg('.pill-late'),
  latePillText: fg('.pill-late'),
  primary: bg('.btn-primary'),
  primaryText: fg('.btn-primary'),
};

const DIALOG: Record<string, Probe> = {
  dialog: bg('dialog.dialog[open]'),
  dialogText: fg('dialog.dialog[open]'),
  backdrop: { selector: 'dialog.dialog[open]', property: 'background-color', pseudo: '::backdrop' },
  fieldError: fg('.field-error'),
  invalidRing: { selector: '.field [aria-invalid="true"]', property: 'box-shadow' },
  input: bg('.field input'),
  secondary: bg('dialog.dialog[open] .btn-secondary'),
  secondaryText: fg('dialog.dialog[open] .btn-secondary'),
};

const DELETE_DIALOG: Record<string, Probe> = {
  danger: bg('dialog.dialog[open] .btn-danger'),
  dangerText: fg('dialog.dialog[open] .btn-danger'),
};

const MIDNIGHT = 'rgb(7, 59, 76)';
const WHITE = 'rgb(255, 255, 255)';
const SEA_GREEN = 'rgb(6, 214, 160)';
const SEA_MIST = 'rgb(205, 216, 219)';
const CERULEAN = 'rgb(17, 138, 178)';
const CERULEAN_DARK = 'rgb(14, 112, 144)';
const RASPBERRY_DARK = 'rgb(179, 23, 63)';

// Light mode as it was before dark mode was added. These values were read from the app before any
// code changed (plan Phase 1); they must not change.
const LIGHT_SHELL = {
  page: 'rgb(240, 244, 245)',
  bodyText: MIDNIGHT,
  sidebar: WHITE,
  currentLinkFill: MIDNIGHT,
  currentLinkText: WHITE,
};

const LIGHT = {
  dashboard: {
    ...LIGHT_SHELL,
    panel: WHITE,
    accent: 'rgb(5, 128, 95)',
    chartLine: SEA_GREEN,
    chartDot: WHITE,
    chartBar: CERULEAN,
    gridline: SEA_MIST,
    axisText: MIDNIGHT,
    stackNew: SEA_GREEN,
    funnelWon: MIDNIGHT,
  },
  pipeline: {
    ...LIGHT_SHELL,
    lane: 'rgba(0, 0, 0, 0)',
    card: WHITE,
    cardLate: RASPBERRY_DARK,
    pillNew: SEA_GREEN,
    pillQualified: 'rgb(255, 193, 69)',
    pillProposal: 'rgb(247, 140, 107)',
    pillNegotiation: CERULEAN_DARK,
    pillNegotiationText: WHITE,
    pillWon: MIDNIGHT,
    pillWonText: WHITE,
    pillLost: SEA_MIST,
    pillLostText: MIDNIGHT,
    addInLane: SEA_MIST,
  },
  deals: {
    ...LIGHT_SHELL,
    table: WHITE,
    filterChosenFill: MIDNIGHT,
    filterChosenText: WHITE,
    latePillFill: 'rgb(251, 227, 234)',
    latePillText: RASPBERRY_DARK,
    primary: SEA_GREEN,
    primaryText: MIDNIGHT,
  },
  dialog: {
    dialog: WHITE,
    dialogText: MIDNIGHT,
    backdrop: 'rgba(7, 59, 76, 0.45)',
    fieldError: RASPBERRY_DARK,
    invalidRing: `${RASPBERRY_DARK} 0px 0px 0px 2px inset`,
    input: 'rgb(240, 244, 245)',
    secondary: SEA_MIST,
    secondaryText: MIDNIGHT,
  },
  deleteDialog: {
    danger: RASPBERRY_DARK,
    dangerText: WHITE,
  },
  hover: {
    primary: 'rgb(5, 199, 147)',
    secondary: 'rgb(191, 205, 209)',
    danger: 'rgb(156, 19, 54)',
  },
};

async function openDashboard(page: Page) {
  await page.goto('/dashboard');
  await expect(page.locator('.recharts-line-curve')).toBeVisible();
}

async function openPipeline(page: Page) {
  await page.goto('/pipeline');
  await expect(page.locator('.card').first()).toBeVisible();
}

async function openDeals(page: Page) {
  await page.goto('/deals');
  await expect(page.locator('.pill-late').first()).toBeVisible();
}

/** Open the Add deal form and save it empty, so the field errors show. */
async function openAddDealWithErrors(page: Page) {
  await page.getByRole('button', { name: 'Add deal' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add deal' });
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.locator('.field-error').first()).toBeVisible();
  return dialog;
}

async function openDeleteDialog(page: Page) {
  const first = (await page.locator('table.data-table tbody tr td:first-child a').first().textContent())!;
  await page.getByRole('button', { name: `Delete ${first}`, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: `Delete ${first}?` });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** The background of a control while the mouse is over it. */
async function hoverColour(page: Page, selector: string): Promise<string> {
  const control = page.locator(selector).first();
  await control.hover();
  return control.evaluate((element) => getComputedStyle(element).backgroundColor);
}

test.describe('light mode', () => {
  test('is unchanged on the Dashboard', async ({ page }) => {
    await openDashboard(page);
    expect(await readColours(page, DASHBOARD)).toEqual(LIGHT.dashboard);
  });

  test('is unchanged on the Pipeline', async ({ page }) => {
    await openPipeline(page);
    expect(await readColours(page, PIPELINE)).toEqual(LIGHT.pipeline);
  });

  test('is unchanged on the Deals table and in the dialogs', async ({ page }) => {
    await openDeals(page);
    expect(await readColours(page, DEALS)).toEqual(LIGHT.deals);
    expect(await hoverColour(page, '.btn-primary')).toBe(LIGHT.hover.primary);

    await openAddDealWithErrors(page);
    expect(await readColours(page, DIALOG)).toEqual(LIGHT.dialog);
    expect(await hoverColour(page, 'dialog.dialog[open] .btn-secondary')).toBe(LIGHT.hover.secondary);
    await page.keyboard.press('Escape');

    await openDeleteDialog(page);
    expect(await readColours(page, DELETE_DIALOG)).toEqual(LIGHT.deleteDialog);
    expect(await hoverColour(page, 'dialog.dialog[open] .btn-danger')).toBe(LIGHT.hover.danger);
  });
});

const DARK_PAGE = 'rgb(4, 35, 46)';
const BLACK = 'rgb(0, 0, 0)';
const SEA_MIST_INK = SEA_MIST;
const DARK_ALERT_TEXT = 'rgb(255, 143, 168)';

type ThemeName = 'Light' | 'Dark' | 'System';

/** Choose a theme with the mouse, then close the menu so that the page is as it was. */
async function chooseTheme(page: Page, name: ThemeName) {
  const panel = await openUserMenu(page);
  const radio = panel.getByRole('group', { name: 'Theme' }).getByRole('radio', { name, exact: true });
  await radio.click();
  await expect(radio).toBeChecked();
  // Choosing leaves the menu open.
  await expect(panel).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
}

/** The user menu shows this theme as the chosen one, and no other. */
async function expectChosen(page: Page, name: ThemeName) {
  const panel = await openUserMenu(page);
  for (const each of ['Light', 'Dark', 'System']) {
    await expect(panel.getByRole('radio', { name: each, exact: true })).toBeChecked({ checked: each === name });
  }
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
}

/** Change the device's own setting, and wait until the page has been told. */
async function setDevice(page: Page, colorScheme: 'light' | 'dark') {
  await page.emulateMedia({ colorScheme });
  await page.evaluate(async (scheme) => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    while (!matchMedia(`(prefers-color-scheme: ${scheme})`).matches) await frame();
    // The change event goes out with the next frame.
    await frame();
    await frame();
  }, colorScheme);
}

/** The mode on screen and the saved choice. */
async function mode(page: Page) {
  return page.evaluate(() => ({
    theme: document.documentElement.getAttribute('data-theme'),
    saved: localStorage.getItem('accountable-theme'),
  }));
}

const SECTIONS = ['/dashboard', '/organizations', '/contacts', '/deals', '/pipeline', '/deals/1', '/no-such-page'];

const DARK_SURFACES = { page: DARK_PAGE, panel: BLACK };
const SURFACES = { page: bg('body'), panel: bg('.panel') };

test('the app opens in light mode', async ({ page }) => {
  await page.goto('/dashboard');
  await expectChosen(page, 'Light');
  expect(await mode(page)).toEqual({ theme: null, saved: null });
});

test('with nothing chosen, a dark device still opens in light mode', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openDashboard(page);
  await expectChosen(page, 'Light');
  expect(await mode(page)).toEqual({ theme: null, saved: null });
  expect(await readColours(page, DASHBOARD)).toEqual(LIGHT.dashboard);
});

test('the user menu is on every page, at the right of the top bar', async ({ page }) => {
  for (const path of SECTIONS) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const button = userMenuButton(page);
    await expect(button).toBeVisible();
    await expect(button.locator('[aria-hidden="true"]')).toHaveText('JS');
    const bar = (await page.getByRole('banner').boundingBox())!;
    const box = (await button.boundingBox())!;
    // In the last tenth of the bar.
    expect(box.x).toBeGreaterThan(bar.x + bar.width * 0.9);

    const panel = await openUserMenu(page);
    await expect(panel).toContainText(JANE.name);
    await expect(panel).toContainText(JANE.email);
    await expect(panel.getByRole('group', { name: 'Theme' }).getByRole('radio')).toHaveCount(3);
    await expect(panel.getByRole('button', { name: 'Sign out' })).toBeVisible();
  }
});

test('Dark makes the page dark at once, and it is kept after a reload and on another section', async ({ page }) => {
  await openDashboard(page);
  await chooseTheme(page, 'Dark');
  expect(await mode(page)).toEqual({ theme: 'dark', saved: 'dark' });
  expect(await readColours(page, { page: bg('body'), panel: bg('.panel'), sidebar: bg('.side'), text: fg('body') })).toEqual({
    page: DARK_PAGE,
    panel: BLACK,
    sidebar: BLACK,
    text: SEA_MIST_INK,
  });

  await page.reload();
  await expectChosen(page, 'Dark');
  expect(await readColours(page, SURFACES)).toEqual(DARK_SURFACES);

  await page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Pipeline' }).click();
  await expect(page.locator('.card').first()).toBeVisible();
  await expectChosen(page, 'Dark');
  expect(await readColours(page, { page: bg('body'), card: bg('.card') })).toEqual({ page: DARK_PAGE, card: BLACK });
});

// The mode is set before the app's own code runs, so a page never opens in the other mode.
for (const { saved, device, shown } of [
  { saved: 'dark', device: 'light', shown: 'dark' },
  { saved: 'light', device: 'dark', shown: null },
  { saved: 'system', device: 'dark', shown: 'dark' },
  { saved: 'system', device: 'light', shown: null },
] as const) {
  test(`no flash of the other mode: ${saved} chosen, on a ${device} device`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: device });
    await page.addInitScript((theme) => {
      localStorage.setItem('accountable-theme', theme);
      // Every mode the page has from before its body exists until the test looks.
      const seen: (string | null)[] = [];
      (window as unknown as { modesSeen: (string | null)[] }).modesSeen = seen;
      const note = () => {
        const now = document.documentElement.getAttribute('data-theme');
        if (seen.at(-1) !== now || seen.length === 0) seen.push(now);
      };
      new MutationObserver((_, observer) => {
        if (!document.getElementById('root')) return;
        note();
        observer.disconnect();
        new MutationObserver(note).observe(document.documentElement, { attributeFilter: ['data-theme'] });
      }).observe(document, { childList: true, subtree: true });
    }, saved);
    await openDashboard(page);
    expect(await page.evaluate(() => (window as unknown as { modesSeen: (string | null)[] }).modesSeen)).toEqual([shown]);
    expect(await readColours(page, SURFACES)).toEqual(shown === 'dark' ? DARK_SURFACES : { page: LIGHT.dashboard.page, panel: WHITE });
  });
}

test('Light brings light mode back, also after a reload', async ({ page }) => {
  await openPipeline(page);
  await chooseTheme(page, 'Dark');
  expect(await mode(page)).toEqual({ theme: 'dark', saved: 'dark' });
  await chooseTheme(page, 'Light');
  expect(await mode(page)).toEqual({ theme: null, saved: 'light' });
  expect(await readColours(page, PIPELINE)).toEqual(LIGHT.pipeline);
  await page.reload();
  await expect(page.locator('.card').first()).toBeVisible();
  await expectChosen(page, 'Light');
  expect(await mode(page)).toEqual({ theme: null, saved: 'light' });
  expect(await readColours(page, PIPELINE)).toEqual(LIGHT.pipeline);
});

test('System follows the device, also when it changes while the page is open', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openDashboard(page);
  await chooseTheme(page, 'System');
  expect(await mode(page)).toEqual({ theme: 'dark', saved: 'system' });
  expect(await readColours(page, SURFACES)).toEqual(DARK_SURFACES);

  await setDevice(page, 'light');
  expect(await mode(page)).toEqual({ theme: null, saved: 'system' });
  // The charts draw again too.
  await expect.poll(() => readColours(page, DASHBOARD)).toEqual(LIGHT.dashboard);

  await setDevice(page, 'dark');
  expect(await mode(page)).toEqual({ theme: 'dark', saved: 'system' });
  await expect.poll(() => readColours(page, { gridline: DASHBOARD.gridline })).toEqual({ gridline: 'rgb(36, 68, 79)' });

  await page.reload();
  await expectChosen(page, 'System');
  expect(await mode(page)).toEqual({ theme: 'dark', saved: 'system' });
});

test('Light and Dark ignore the device', async ({ page }) => {
  await openDashboard(page);
  // System first, so that leaving it is covered too.
  await chooseTheme(page, 'System');
  await chooseTheme(page, 'Light');
  await setDevice(page, 'dark');
  expect(await mode(page)).toEqual({ theme: null, saved: 'light' });
  await page.reload();
  await expectChosen(page, 'Light');
  expect(await mode(page)).toEqual({ theme: null, saved: 'light' });

  await chooseTheme(page, 'Dark');
  await setDevice(page, 'light');
  expect(await mode(page)).toEqual({ theme: 'dark', saved: 'dark' });
  await page.reload();
  await expectChosen(page, 'Dark');
  expect(await mode(page)).toEqual({ theme: 'dark', saved: 'dark' });
});

test('the theme stays after signing out, on the sign-in screen too', async ({ page }) => {
  await openDashboard(page);
  await chooseTheme(page, 'Dark');
  await (await openUserMenu(page)).getByRole('button', { name: 'Sign out' }).click();
  const signIn = page.getByRole('heading', { level: 1, name: 'Sign in' });
  await expect(signIn).toBeVisible();
  expect(await mode(page)).toEqual({ theme: 'dark', saved: 'dark' });
  expect(await readColours(page, SURFACES)).toEqual(DARK_SURFACES);
  await page.reload();
  await expect(signIn).toBeVisible();
  expect(await mode(page)).toEqual({ theme: 'dark', saved: 'dark' });
  expect(await readColours(page, SURFACES)).toEqual(DARK_SURFACES);

  await page.getByLabel('Email').fill(JANE.email);
  await page.getByLabel('Password').fill(testPassword());
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expectChosen(page, 'Dark');
  expect(await mode(page)).toEqual({ theme: 'dark', saved: 'dark' });
});

test('in dark mode, dialogs, form errors and Late labels use the dark tokens', async ({ page }) => {
  await openDeals(page);
  await chooseTheme(page, 'Dark');
  expect(await readColours(page, DEALS)).toEqual({
    page: DARK_PAGE,
    bodyText: SEA_MIST_INK,
    sidebar: BLACK,
    currentLinkFill: SEA_MIST,
    currentLinkText: MIDNIGHT,
    table: BLACK,
    filterChosenFill: SEA_MIST,
    filterChosenText: MIDNIGHT,
    latePillFill: 'rgb(61, 15, 28)',
    latePillText: DARK_ALERT_TEXT,
    primary: SEA_GREEN,
    primaryText: MIDNIGHT,
  });

  await openAddDealWithErrors(page);
  expect(await readColours(page, DIALOG)).toEqual({
    dialog: BLACK,
    dialogText: SEA_MIST_INK,
    backdrop: 'rgba(0, 0, 0, 0.7)',
    fieldError: DARK_ALERT_TEXT,
    invalidRing: `${DARK_ALERT_TEXT} 0px 0px 0px 2px inset`,
    input: DARK_PAGE,
    secondary: SEA_MIST,
    secondaryText: MIDNIGHT,
  });
  await page.keyboard.press('Escape');

  await openDeleteDialog(page);
  expect(await readColours(page, DELETE_DIALOG)).toEqual(LIGHT.deleteDialog);
  await page.keyboard.press('Escape');

  await openPipeline(page);
  expect(await readColours(page, { cardLate: fg('.card .late'), pillWon: bg('.pill-won'), pillWonText: fg('.pill-won') })).toEqual({
    cardLate: DARK_ALERT_TEXT,
    pillWon: 'rgb(44, 125, 150)',
    pillWonText: WHITE,
  });
});

test('in dark mode, the charts are dark too', async ({ page }) => {
  await openDashboard(page);
  await chooseTheme(page, 'Dark');
  // The charts draw again with the dark tokens, with no reload.
  await expect.poll(() => readColours(page, { gridline: DASHBOARD.gridline })).toEqual({ gridline: 'rgb(36, 68, 79)' });
  expect(await readColours(page, { axisText: DASHBOARD.axisText, chartDot: DASHBOARD.chartDot, chartLine: DASHBOARD.chartLine, chartBar: DASHBOARD.chartBar, funnelWon: DASHBOARD.funnelWon })).toEqual({
    axisText: SEA_MIST_INK,
    chartDot: BLACK,
    chartLine: SEA_GREEN,
    chartBar: CERULEAN,
    funnelWon: 'rgb(44, 125, 150)',
  });
});

test('the theme can be chosen from the keyboard', async ({ page }) => {
  await openDashboard(page);
  await tabTo(page, userMenuButton(page));
  await page.keyboard.press('Space');
  const panel = await userMenuPanel(page);
  await page.keyboard.press('Tab');
  await expect(panel.getByRole('radio', { name: 'Light' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(panel.getByRole('radio', { name: 'Dark' })).toBeChecked();
  expect(await mode(page)).toEqual({ theme: 'dark', saved: 'dark' });
  await page.keyboard.press('ArrowLeft');
  await expect(panel.getByRole('radio', { name: 'Light' })).toBeChecked();
  expect(await mode(page)).toEqual({ theme: null, saved: 'light' });
});
