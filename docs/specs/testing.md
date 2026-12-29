# Checks and tests

The commands, the hooks, the tests, the acceptance criteria and the manual check. Part of [the spec](../spec.md), which has the index.

## 4.12 Commands

| Command | What it does |
|---|---|
| `npm install` | First-time setup. Installs the frontend packages. Run once. |
| `npm run dev` | Starts the backend on 127.0.0.1:8000 and the frontend on localhost:5173. Stop with Ctrl+C. |
| `npm test` | Runs Vitest, pytest and Playwright. Fails if any test fails. |
| `npm run test:web`, `npm run test:api`, `npm run test:e2e` | Runs one part: Vitest, pytest or Playwright. `test:web` and `test:api` fail if unit test coverage falls below 80%: statements, branches, functions and lines on the frontend (shared test helpers excluded), lines and branches on the backend. |
| `npm run check` | The full quality gate. Runs `check:quick`, then the end-to-end tests. Fails if any part fails. |
| `npm run check:quick` | Every check except the end-to-end tests: `lint`, `typecheck`, `check:secrets`, `test:web` and `test:api`. |
| `npm run lint` | Prettier and ESLint on the frontend, `ruff format --check` and `ruff check` on the backend. ESLint's `complexity` rule and ruff's C901 rule allow at most 15 per function. |
| `npm run typecheck` | `tsc` on the frontend and `ty check --error-on-warning` on the backend. |
| `npm run check:secrets` | gitleaks across the git history and across the files in the repo folder, allowing the git-ignored `.env` and skipping installed packages, caches and local databases (`.gitleaks.toml`). |
| `npm install` (hooks) | Its `prepare` script runs `lefthook install`, which installs the pre-commit hook. |
| `npm run format` | Fixes the formatting: Prettier on the frontend, `ruff format` and ruff's safe fixes on the backend. |
| `npm run seed` | Asks for confirmation, then replaces all data with the sample data. `-- --yes` skips the question. `-- --yes --profile large` loads the large profile (4.11). |

Hooks:

- **Pre-commit (lefthook, `lefthook.yml`):** formats the staged files with Prettier and ruff and stages them again, then runs `npm run lint`, `npm run typecheck` and gitleaks on the staged changes. It skips the tests so it stays quick. `git commit --no-verify` skips it; CI does not.
- **CI (`.github/workflows/ci.yml`):** one job, `check`, on every push to any branch, with no secrets. It installs gitleaks (a pinned release, checked against its checksums) and scans the whole history and the files first, so a leaked secret fails the run straight away. Then it installs Node 26 and the latest uv, runs `npm ci` and `npm run check:quick`. It leaves out the end-to-end tests, which took most of each run's time, so `npm run check` on the developer's computer is the only run of them: run it before each merge.
- **Claude Code Stop hook (`.claude/hooks/check-on-stop.sh`):** when the agent finishes a turn, it runs `npm run check:quick` and sends any failure back to the agent to fix. It blocks once: when the agent is already continuing because of the hook, it lets it stop.
- **Claude Code PreToolUse hook (`.claude/hooks/block-env-edit.sh`):** blocks any edit to `.env` or `.env.*` (not `.env.example`), by the file tools or by a Bash command that writes to one.

Prerequisites: Node.js 24 or later (26 is the current LTS), uv, Google Chrome for the end-to-end tests, and gitleaks for `npm run check`. uv installs Python 3.12 if it is missing; `.python-version` names the version. The first `npm run dev` installs the Python packages through `uv run`.

## 4.13 Testing

| Layer | Tool | What it covers |
|---|---|---|
| Rules | pytest | Probability rule, expected revenue rounding, late deals, funnel counts, the 12-month window, follow-up windows, timeline order |
| API and domain modules | pytest with a temporary database | Every endpoint. Validation. Delete clean-up (R8). Pipeline moves and positions. Stage change entries. Customer promotion. Dashboard figures with a fixed date. Startup does not reload sample data after deletes. Reset. Sample data contents. Restart keeps data (a test starts a second app instance on the same file). No raw SQL: a test searches the backend source for `text(` and for string-based `execute` calls. |
| Frontend logic | Vitest | Money and date formatting, board moves and totals, timeline labels. Reading and saving the mode: light by default, an unknown value read as light, and a `localStorage` that fails. |
| Components | Vitest and Testing Library | Headings set `aria-sort`. Forms show errors beside fields. The confirmation shows the impact text and focuses Cancel. Dialogs trap and return focus. Pipeline moves are announced, and a refused move is put back. The Dark mode switch has its label and `aria-checked`, sets `data-theme` and saves the choice. |
| End to end | Playwright Test in `e2e/`, with installed Chrome | The journeys below. |
| Manual | Checklist in section 7 | Mac, Linux and Windows, in Chrome (criterion 8) |

End-to-end journeys, in `e2e/tests/`. Every test fails on any console error and on any request to a host other than localhost (`e2e/fixtures.ts`). The criterion column refers to section 6.

| File | Journey | Criterion |
|---|---|---|
| `start.spec.ts` | Start the app, land on the Dashboard, see sample data on each section. An unknown address shows Page not found with a link back. | 1 |
| `records.spec.ts` | For organizations, contacts and deals: add, search, sort, edit and delete. Delete shows the impact text, has Cancel focused, and deletes only on Delete. Changes survive a reload. Each Edit and Delete button names its record. A deal added from the Deals page starts at New. Deleting from a record's own detail page goes back to the list with no console error. | 2 |
| `contacts.spec.ts` | Filter by lead, qualified and customer. Open a contact and follow the link to its organization and its deals. | 3 |
| `pipeline.spec.ts` | Drag a card to another column by mouse. The deals list shows the new stage and probability. Drop a card above, between and below others in its column, and reload to confirm the place. The totals change at once. Add a deal in a column. Late cards show the Late marker. | 4 |
| `pipeline-keyboard.spec.ts` | Move a card between columns and places with the keyboard alone. Space picks up, arrows move, Space drops, Escape cancels. | 4, 8 |
| `activities.spec.ts` | Log a note, call and email on a contact and on a deal. The timeline shows them newest first, with a stage change entry after a move. The contact timeline shows the stage changes on its deals. Set a follow-up, see it on the Dashboard, mark it done, and see it leave the Dashboard. | 5 |
| `dashboard.spec.ts` | Mark a deal won. The revenue and deals-won figures change, and the funnel moves. Add a follow-up and see it. The funnel note is present. | 6 |
| `persistence.spec.ts` | Make changes, refresh, stop and start the servers, and confirm the changes are still there. Run the reset and confirm the sample data returns. | 2 |
| `keyboard.spec.ts` | One keyboard-only pass: add, edit, delete, sort, search, filter, log an activity, mark a follow-up done, and move a card. | 8 |
| `accessibility.spec.ts` | An axe scan of every page finds no serious or critical violations. | 7, 8 |
| `layout.spec.ts` | At 1280 px there is no sideways scrolling. The six pipeline columns fit on the screen. | 7 |
| `performance.spec.ts` | Each screen, the five sections and the three detail pages, shows its main content within one second on the sample data. The same check on the large profile (500 deals, 1,000 contacts). | R22 |
| `smoke.spec.ts` | The health check answers `ok`, and the app opens with a main heading. | 1 |
| `theme.spec.ts` | The app opens in light mode. The switch is on every page. Turning it on makes the page dark at once; after a reload and on another section it is still dark. Turning it off brings light mode back, also after a reload. The page and panel colours match the tokens in each mode. Light mode's colours on the Dashboard and the Pipeline are the same as before this change. | 9 |
| `accessibility.spec.ts` (dark) | The same axe scan of every page, and of an open dialog, in dark mode. It finds no serious or critical violations, which covers colour contrast. | 9 |
| `screenshots.spec.ts` | Saves screenshots of the Dashboard and the Pipeline at 1280 px, in light and dark mode, to `docs/changes/dark-mode/`, for review by eye. | 7, 9 |

The end-to-end run starts its own backend and frontend, on ports 8010 and 5180. It sets `ACCOUNTABLE_DB_PATH` to `e2e/.tmp/test.db`, rebuilds that database with the sample data, and then runs. The restart test starts a second pair on ports 8020 and 5190, with `e2e/.tmp/persistence.db`. The real `data/accountable.db` is never touched.

## 5. Design decisions

21\. **Quality checks, and one lint exception.** `npm run check` (4.12) must pass before work is done, and no rule is weakened without the owner's approval. The frontend uses TypeScript 6.0 until typescript-eslint supports TypeScript 7. The one approved exception is in `ui/Table.tsx`: the table's single delegated click handler for the links in its cells (R22) turns off jsx-a11y's `click-events-have-key-events` and `no-noninteractive-element-interactions` on that line only. The table is not interactive itself; the links are, and they work from the keyboard.

## 6. Acceptance criteria

Accountable works when all of these are true. Section 4.13 and section 7 check them. Which of them have been checked, and when, is in [STATUS.md](../STATUS.md).

| Criterion | Requirements | Checked by |
|---|---|---|
| 1. Someone non-technical can start Accountable with the one documented command, open it in a browser and land on the Dashboard, with sample data on every screen. | R1, R2, R3, R23 | End to end: start and navigate. Manual checklist. |
| 2. Organizations, contacts (leads, qualified contacts and customers) and deals can each be added, found by searching, sorted, edited and deleted from their tables, and every change is still there after a refresh and after a restart. Deleting asks first. The reset command brings back the sample data. | R4 to R8, R18, R19 | End to end: records journey. pytest: API, delete rules, persistence and reset. |
| 3. Contacts can be filtered by status, and each record's page shows the records it's linked to. | R5, R4, R6 | End to end: status filter and detail pages. |
| 4. Dragging a deal to another column changes its stage and its probability of close, and the deals list shows both. A card dropped anywhere in a column stays there after a refresh. The totals and expected revenue change as soon as the card moves. A deal added in a column starts at that stage, and late deals stand out. | R6, R13, R14, R15, R16 | End to end: pipeline by mouse and by keyboard. pytest: move rules and positions. |
| 5. An activity or follow-up logged on a contact or deal appears in its timeline, newest first, and so does an entry for each change of stage. A contact's timeline also shows the stage changes on its deals. Follow-ups show on the Dashboard as upcoming or overdue until they're marked done. | R9 to R12 | End to end: log, timeline, follow-up, mark done. pytest: timeline order and follow-up windows. |
| 6. The Dashboard's figures match the data, and they reflect a deal marked won or a new follow-up. | R10, R17 | pytest: dashboard with a fixed date. End to end: tiles change after a deal is won. |
| 7. Every screen is sharp, modern and professional, and follows the brand. The Dashboard is visually strong, with a line chart, a bar chart and a visual of the pipeline. Someone judges it by eye, against the brand guidelines. | R20, R24 | Screenshots at 1280 px for review. Manual checklist. |
| 8. Someone has used it end to end in Google Chrome, on Mac, Linux and Windows, the way a salesperson would: every section and every action, each screen checked by eye, with no errors in the browser's console. Passing tests is necessary, but it isn't enough. | R21, R22, R23 | End to end: no console errors, speed, keyboard pass. Manual checklist on each operating system. |
| 9. A Dark mode switch on every page turns every section dark, including charts, dialogs and messages, and the choice is still there after a reload. Light mode stays the default and looks as it did. Dark mode text passes the same contrast checks, and someone judges both modes by eye against the brand. | R20, R21, R25 | End to end: theme journey, axe scan in dark mode, screenshots of the Dashboard and the Pipeline in both modes. Manual checklist. |

## 7. Manual check (criterion 8)

Run on each of Mac, Linux and Windows, in Google Chrome. Record the date and the result in [STATUS.md](../STATUS.md).

- [ ] `npm install`, then `npm run dev`. The Dashboard opens with sample data.
- [ ] Walk through each section and each action in R2 to R17.
- [ ] Use the keyboard alone for one pass: add, edit, delete, sort, search, filter, log an activity, mark a follow-up done, move a card.
- [ ] Look at each screen at 1280 px and at a wider size. Check each against section 4.8.
- [ ] Open the browser console on each screen. There are no errors.
- [ ] Refresh the page, then stop and start the app. The changes are still there.
- [ ] Run `npm run seed -- --yes`. The sample data returns.
- [ ] Turn off the Wi-Fi. The app still runs.
- [ ] Check the keyboard announcements on the Pipeline with a screen reader.
- [ ] Turn on Dark mode. Walk through every section, open a dialog, trigger a form error, and look at the charts. Reload: it is still dark. Turn it off: light mode looks as before.
