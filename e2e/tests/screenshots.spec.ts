// Criterion 9 (R25): screenshots of the Dashboard and the Pipeline at 1280 px, in light and dark
// mode, saved to docs/changes/dark-mode/ for review by eye. They are not compared: font rendering
// differs between Mac and Linux, and the sample dates follow the day the data loads.
//
// Runs only with SAVE_SCREENSHOTS=1, so `npm run check` does not rewrite the saved images:
//   SAVE_SCREENSHOTS=1 npx playwright test --config e2e/playwright.config.ts screenshots
import path from 'node:path';
import { expect, repoRoot, test } from '../fixtures';

const OUT = path.join(repoRoot, 'docs', 'changes', 'dark-mode');

const SCREENS = [
  { name: 'dashboard', path: '/dashboard', ready: '.recharts-line-curve' },
  { name: 'pipeline', path: '/pipeline', ready: '.card' },
];

test.skip(process.env.SAVE_SCREENSHOTS !== '1', 'Set SAVE_SCREENSHOTS=1 to save the screenshots.');

for (const screen of SCREENS) {
  for (const mode of ['light', 'dark'] as const) {
    test(`saves ${screen.name}-${mode}.png`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.addInitScript((theme) => localStorage.setItem('accountable-theme', theme), mode);
      await page.goto(screen.path);
      await expect(page.locator(screen.ready).first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      await page.screenshot({ path: path.join(OUT, `${screen.name}-${mode}.png`), fullPage: true });
    });
  }
}
