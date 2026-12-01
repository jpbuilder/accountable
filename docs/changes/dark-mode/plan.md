# Plan: dark mode

This plan builds R25 and the dark-mode parts of spec 4.8, 4.9 and 4.13, from [intent.md](intent.md). Where this plan and `docs/spec.md` differ, the spec is right.

The backend, the API and the database do not change. No new dependencies are added.

## 1. Files that change

| File | Change |
|---|---|
| `frontend/index.html` | A small script in `<head>`, before the app's entry point, that reads `localStorage['accountable-theme']` and sets `data-theme="dark"` on `<html>` when it is `dark`. It is wrapped in `try`, so a blocked `localStorage` leaves light mode. |
| `frontend/src/styles/tokens.css` | Adds the tokens that are missing today, with today's light values: `--strong` and `--on-strong` (Strong fill and its text), `--stage-won` as its own value, `--alert-text` (the spec's Late text, also used for form errors and failure messages), `--late-tint` (renamed from `--raspberry-tint`), `--cerulean-ink`, `--gridline`, `--backdrop`, and the three button hover shades (`--btn-primary-hover`, `--btn-secondary-hover`, `--btn-danger-hover`). Adds `color-scheme: light` on `:root`. Adds a `:root[data-theme='dark']` block that gives the dark values in spec 4.8, with `color-scheme: dark`. |
| `frontend/src/styles/global.css` | Uses tokens only. The four hex and rgba values (lines 340, 349, 358, 944 and 1110 today) become the hover and backdrop tokens. Midnight used as a fill (skip link, current sidebar link, chosen filter tab) becomes `--strong` with `--on-strong` text; the Won pill uses `--stage-won`. Raspberry dark used as text (the Late label on cards and pills, field errors, form errors, the invalid-field ring) becomes `--alert-text`; the Delete button keeps `--raspberry-dark` as its fill. Cerulean text uses `--cerulean-ink`. Adds the styles for the Dark mode switch at the foot of `.side`. |
| `frontend/src/theme.ts` (new) | `readTheme()`, `saveTheme(theme)`, `applyTheme(theme)` and a `useTheme()` hook built on `useSyncExternalStore`, so the switch and the Dashboard charts share one source. Saving that throws is caught; the mode still changes for the session. |
| `frontend/src/theme.test.ts` (new) | Vitest tests for `theme.ts`. |
| `frontend/src/ui/AppShell.tsx` | Adds `ThemeSwitch`, a `<button role="switch" aria-checked>` with the visible label "Dark mode", at the foot of the sidebar, under the nav. |
| `frontend/src/ui/AppShell.test.tsx` | Tests for the switch. |
| `frontend/src/pages/Dashboard.tsx` | Removes the `COLOURS` table of hex values. The sized blocks (the stacked bar, the stage tiles, the funnel, the figure dots and the recent-activity dots) use `var(--stage-…)` and other tokens in their inline styles. The Recharts charts get their colours from a `useChartColours()` hook that reads the token values from `getComputedStyle(document.documentElement)` and reads them again when `useTheme()` changes. The line chart's point fill uses `--panel`; the tooltip uses `--strong` and `--on-strong`; gridlines and the cursor use `--gridline`; the axis labels use `--ink`. `STAGE_COLOURS` becomes a map of token names. |
| `frontend/src/pages/Dashboard.test.tsx` | Tests that the charts take their colours from the tokens and redraw when the mode changes. |
| `e2e/tests/theme.spec.ts` (new) | The theme journey in spec 4.13, and the check that light mode is unchanged. |
| `e2e/tests/accessibility.spec.ts` | Runs the same page and dialog scans again in dark mode. |
| `e2e/tests/screenshots.spec.ts` (new) | Saves `dashboard-light.png`, `dashboard-dark.png`, `pipeline-light.png` and `pipeline-dark.png` at 1280 px to `docs/changes/dark-mode/`. It runs only when `SAVE_SCREENSHOTS=1` is set (see Risks), so `npm run check` does not rewrite them. |
| `frontend/src/ui/Table.tsx` (added during the build) | Not dark mode: a fix for two flaky end-to-end failures the new tests showed. The search box passes its text on when it loses focus, and `useListState` builds each address update on the one before. Tests in `Table.test.tsx`; described in spec 4.9. |
| `docs/STATUS.md` | A dark-mode entry under "Done so far", with the test counts and the run of `npm run check`. |

## 2. Order of work

Each phase ends with its own tests passing and `npm run check:quick` green.

**Phase 1: pin down light mode as it is today.** Before any code changes, write the light-mode part of `theme.spec.ts`. It reads the computed colours of a fixed list of elements on the Dashboard, the Pipeline, the Deals table and an open dialog: page and panel backgrounds, body text, the current sidebar link, a chosen filter tab, each stage pill, a Late label, the primary, secondary and Delete buttons, a field error, the dialog backdrop, and the chart line, bars, gridlines and axis text. It checks them against the values they have now. Run it on the unchanged code: it must pass. This is the proof that light mode "looks exactly as today".

**Phase 2: every colour becomes a token, light mode only.** Add the new tokens with today's values to `tokens.css`. Move the hard-coded colours out of `global.css` and swap the Midnight fills, the Raspberry dark text and the Cerulean text for the role tokens above. Change `Dashboard.tsx` to use tokens: `var(--…)` in the sized blocks and `useChartColours()` for Recharts. At this point nothing is dark yet. Run the Phase 1 test, the existing axe scans and the Vitest suite. All must pass with no change to light mode. Check with `grep` that no `#` hex or `rgb(` value is left in `frontend/src` outside `tokens.css` (test files excepted).

**Phase 3: the dark values.** Add the `:root[data-theme='dark']` block and `color-scheme` to `tokens.css`, with the values and the ratios in spec 4.8. Check by setting the attribute by hand in the browser on each page.

**Phase 4: the choice and the switch.** Write `theme.ts` and its tests. Add the script to `index.html`. Add `ThemeSwitch` to `AppShell` with its styles: a Sea Mist track when off, Sea Green when on, a Midnight knob, the visible words "Dark mode" and the usual focus ring. Write the AppShell tests.

**Phase 5: the charts follow the mode.** Connect `useChartColours()` to `useTheme()`, so the Recharts charts redraw when the switch changes. Write the Dashboard tests.

**Phase 6: end-to-end tests.** Finish `theme.spec.ts`, add the dark pass to `accessibility.spec.ts`, and add `screenshots.spec.ts`. Fix any contrast problem axe finds by changing a dark token value in `tokens.css`, and update the ratio in spec 4.8 to match.

**Phase 7: screenshots and the full check.** Run `SAVE_SCREENSHOTS=1 npx playwright test screenshots` (through the e2e config) to save the four screenshots. Run `npm run check` and fix every failure. Update `docs/STATUS.md`.

## 3. Risks

- **Light mode changes by accident.** Phase 2 touches most rules in `global.css` and the Dashboard charts, though no light value should change. The Phase 1 test pins the computed colours before the change, and the existing axe and layout tests still run. Swapping Midnight for `--strong` and Raspberry dark for `--alert-text` is where a slip is most likely: each rule is checked to see whether it is a fill or text.
- **Pixel comparisons would not work.** Screenshot comparison differs between Mac and the Linux CI machine in font rendering, so it is not used as proof. The computed-colour check in Phase 1 is exact on both, and the screenshots are for review by eye.
- **Recharts and CSS variables.** Recharts writes colours as SVG attributes, which cannot read `var(--…)`. `useChartColours()` reads the values instead. In Vitest, jsdom does not load the CSS (`css: false`), so the computed values are empty. The hook falls back to the light values from a small table in the hook itself, and the tests mock `getComputedStyle` where they check the dark values. That fallback table is the one place outside `tokens.css` with colour values. It is only used when the tokens cannot be read, and a unit test checks that it matches the light block of `tokens.css`, so the two cannot drift apart.
- **A flash of light mode on load.** If the mode were set only by React, a page saved as dark would open light for a moment. The script in `index.html` sets the attribute before the CSS paints. `theme.spec.ts` checks that `data-theme` is already `dark` when the page's `DOMContentLoaded` fires.
- **The `index.html` script is outside the linted and typed code.** It is kept to a few lines, with a comment pointing at R25, and `theme.spec.ts` covers it end to end.
- **The Won colour is new.** `#2C7D96` with white text is 4.7:1, only just over 4.5:1. If the owner changes it after the screenshots, recheck the ratio and the spec's table.
- **Error and failure messages.** The spec's dark table names "Late text" for the Late label. The same Raspberry dark text is also used today for field errors, form errors and failure messages, which would be unreadable on black. This plan gives all of them the `--alert-text` token, as R25 asks for messages to follow the mode. The spec table's "Used for" cell is widened to say so in Phase 6.
- **Screenshots in git.** The sample data's dates follow the day it loads, so screenshots taken on another day differ. Writing them on every `npm run check` would leave changed PNGs in git each time. `screenshots.spec.ts` skips unless `SAVE_SCREENSHOTS=1` is set.
- **Coverage.** `theme.ts` and the new hook must keep frontend coverage at 80% or more; their tests cover the failing-`localStorage` and empty-token branches.

## 4. Proof

Unit tests (Vitest):

- `theme.test.ts`: `readTheme()` gives `light` when nothing is saved, when the value is unknown, and when `localStorage` throws. It gives `dark` when `dark` is saved. `saveTheme()` writes the key `accountable-theme`, and does not throw when `localStorage` throws. `applyTheme('dark')` sets `data-theme="dark"` on `<html>`, and `applyTheme('light')` removes it. `useTheme()` re-renders its users when the theme changes.
- `AppShell.test.tsx`: the switch is a `switch` named "Dark mode". It starts with `aria-checked="false"`. Clicking it, or pressing Space or Enter on it, sets `aria-checked="true"`, sets `data-theme="dark"` and saves `dark`. Clicking again reverses all three. It starts checked when `dark` is saved.
- `Dashboard.test.tsx`: the chart colours come from the token values (with `getComputedStyle` mocked to dark values, the line stroke and the bar fill use them). When the theme changes, the charts redraw with the new values. With no CSS loaded, the fallback values equal the light tokens in `tokens.css`. The stacked bar and the funnel use `var(--stage-…)` styles.

End-to-end tests (Playwright, every one with the console-error and localhost-only guards):

- `theme.spec.ts`:
  - Light mode by default: on first visit `<html>` has no `data-theme`, and the switch shows off.
  - Light mode unchanged: the computed colours from Phase 1 match on the Dashboard, the Pipeline, the Deals table and an open dialog.
  - The switch is on every page: each of the five sections, a detail page and Page not found.
  - Turning it on makes the page dark at once: `data-theme` is `dark`, and the page and panel backgrounds are `#04232E` and `#000000`.
  - Remembered after a reload, with `data-theme` already set when the page loads, and on another section.
  - Turning it off brings light mode back, also after a reload.
  - In dark mode, an open dialog, a form error and a Late label use the dark tokens.
  - The charts are dark too: in dark mode the line chart's gridlines and axis labels use the dark Gridline and Ink values.
  - The switch works from the keyboard: Tab to it, Space toggles it.
- `accessibility.spec.ts`: the axe scan of every page and of the three dialogs runs again in dark mode, with no serious or critical violations. This includes WCAG colour contrast.
- `screenshots.spec.ts`, run once with `SAVE_SCREENSHOTS=1`: saves the Dashboard and the Pipeline at 1280 px in light and dark mode to `docs/changes/dark-mode/` (success criterion 3).

The full gate: `npm run check` passes (success criterion 1). `theme.spec.ts` covers success criterion 2.
