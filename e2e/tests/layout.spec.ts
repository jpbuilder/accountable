// Criterion 7 (R15, R20): at 1280 px there is no sideways scrolling, and the six pipeline columns
// fit on the screen.
import { expect, test } from '../fixtures';

test.use({ viewport: { width: 1280, height: 800 } });

for (const path of ['/dashboard', '/organizations', '/organizations/1', '/contacts', '/contacts/1', '/deals', '/deals/1', '/pipeline']) {
  test(`no sideways scrolling on ${path} at 1280 px`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  });
}

test('the six pipeline columns fit on the screen at 1280 px', async ({ page }) => {
  await page.goto('/pipeline');
  const lanes = page.locator('section.lane');
  await expect(lanes).toHaveCount(6);
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  for (const lane of await lanes.all()) {
    const box = (await lane.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.width).toBeGreaterThan(130);
  }
});

test('the record tables fit with their Edit and Delete buttons at 1280 px', async ({ page }) => {
  for (const path of ['/organizations', '/contacts', '/deals']) {
    await page.goto(path);
    const button = page.locator('table.data-table tbody tr').first().getByRole('button', { name: /^Delete / });
    const box = (await button.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(1280);
  }
});

// A window 1280 px wide has 1265 px left for the page beside a 15 px scrollbar. The tests' own
// browser hides its scrollbar, so these two set that width themselves.
test.describe('beside a scrollbar', () => {
  test.use({ viewport: { width: 1265, height: 800 } });

  test('the record tables stay inside their panels', async ({ page }) => {
    for (const path of ['/organizations', '/contacts', '/deals']) {
      await page.goto(path);
      const table = page.locator('table.data-table');
      await expect(table).toBeVisible();
      const { tableRight, panelRight } = await table.evaluate((element) => {
        const panel = element.closest('.table-panel')!;
        return {
          tableRight: element.getBoundingClientRect().right,
          panelRight: panel.getBoundingClientRect().right - parseFloat(getComputedStyle(panel).paddingRight),
        };
      });
      expect(tableRight, path).toBeLessThanOrEqual(panelRight + 0.5);
    }
  });

  test('a long email breaks after the @, not inside a word', async ({ page }) => {
    await page.goto('/contacts/10');
    const email = page.locator('dl.fields dd', { hasText: '@' });
    await expect(email).toHaveText('elena.okafor@aldervinestudio.example');
    const linesOfDomain = await email.evaluate((element) => {
      const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      const tops = new Set<number>();
      while (texts.nextNode()) {
        const text = texts.currentNode as Text;
        const range = document.createRange();
        range.setStart(text, text.data.indexOf('@') + 1);
        range.setEnd(text, text.data.length);
        if (text.data.includes('aldervinestudio')) for (const box of range.getClientRects()) tops.add(box.top);
      }
      return tops.size;
    });
    expect(linesOfDomain).toBe(1);
  });
});

// 1265 px is what a 1280 px window leaves beside a scrollbar, as above.
for (const width of [1280, 1265]) {
  test(`the open search results sit over the Pipeline at ${width} px, and its columns still fit`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/pipeline');
    await expect(page.locator('li.card').first()).toBeVisible();
    await page.getByRole('combobox', { name: 'Search Accountable' }).fill('a');
    // Three groups with more to show make the panel as tall as it gets.
    const results = page.getByRole('listbox', { name: 'Search results' });
    await expect(results.getByRole('option')).toHaveCount(15);

    const { panel, cardsUnder, covered, scrollWidth, clientWidth } = await results.evaluate((list) => {
      const floating = list.parentElement!;
      const box = floating.getBoundingClientRect();
      const under = [...document.querySelectorAll('li.card')].filter((card) => {
        const other = card.getBoundingClientRect();
        return other.left < box.right && other.right > box.left && other.top < box.bottom && other.bottom > box.top;
      });
      // What the mouse would meet, all over the panel. Its rounded corners are left out.
      const notPanel: string[] = [];
      for (let x = box.left + 20; x < box.right - 20; x += 20) {
        for (let y = box.top + 20; y < box.bottom - 20; y += 20) {
          const top = document.elementFromPoint(x, y);
          if (!top || !floating.contains(top)) notPanel.push(`${x},${y}: ${top?.className ?? 'nothing'}`);
        }
      }
      return {
        panel: { left: box.left, right: box.right, top: box.top, bottom: box.bottom },
        cardsUnder: under.length,
        covered: notPanel,
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      };
    });
    expect(panel.left).toBeGreaterThanOrEqual(0);
    expect(panel.top).toBeGreaterThanOrEqual(0);
    expect(panel.right).toBeLessThanOrEqual(width);
    expect(panel.bottom).toBeLessThanOrEqual(800);
    expect(cardsUnder, 'cards under the panel').toBeGreaterThan(0);
    expect(covered, 'places where something is in front of the panel').toEqual([]);
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);

    const lanes = page.locator('section.lane');
    await expect(lanes).toHaveCount(6);
    for (const lane of await lanes.all()) {
      const box = (await lane.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.width).toBeGreaterThan(130);
    }
  });
}

test('a page opens at its top, and Back returns to the place left', async ({ page }) => {
  const sections = page.getByRole('navigation', { name: 'Sections' });
  // Contacts is opened once before: a page seen for the first time is short while it loads, which
  // puts the window at its top by accident.
  await page.goto('/contacts');
  await expect(page.locator('table.data-table caption')).toHaveText('Contacts');
  await sections.getByRole('link', { name: 'Deals' }).click();
  await expect(page.locator('table.data-table caption')).toHaveText('Deals');
  await page.evaluate(() => window.scrollTo(0, 1500));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(1500);

  await sections.getByRole('link', { name: 'Contacts' }).click();
  await expect(page.locator('table.data-table caption')).toHaveText('Contacts');
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Contacts' })).toBeInViewport();

  await page.goBack();
  await expect(page.getByRole('heading', { level: 1, name: 'Deals' })).toBeAttached();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(1500);
});
