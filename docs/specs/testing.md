# Checks and tests

The commands, the hooks, the tests, the acceptance criteria and the manual check. Part of [the spec](../spec.md), which has the index.

## 4.12 Commands

| Command | What it does |
|---|---|
| `npm install` | First-time setup. Installs the frontend packages. Run once, then fill in the settings (4.14). |
| `npm run dev` | Starts the backend on 127.0.0.1:8000 and the frontend on localhost:5173, on the local data. Stop with Ctrl+C. |
| `npm run dev:check` | Starts the same app for ui-check, on ports of its own, with a scratch database and the stand-in for Supabase Auth (4.13). |
| `npm run build` | Builds the frontend into `frontend/dist`. |
| `npm start` | Runs the built app at `http://localhost:8000` as Render runs it, on the team's data (4.10). Run `npm run build` first. |
| `npm test` | Runs Vitest, pytest and Playwright. Fails if any test fails. |
| `npm run test:web`, `npm run test:api`, `npm run test:e2e` | Runs one part: Vitest, pytest or Playwright. `test:web` and `test:api` fail if unit test coverage falls below 80%: statements, branches, functions and lines on the frontend (shared test helpers excluded), lines and branches on the backend. |
| `npm run check` | The full quality gate. Runs `check:quick`, then the end-to-end tests. Fails if any part fails. |
| `npm run check:quick` | Every check except the end-to-end tests: `lint`, `typecheck`, `check:secrets`, `test:web` and `test:api`. |
| `npm run lint` | Prettier and ESLint on the frontend, `ruff format --check` and `ruff check` on the backend. ESLint's `complexity` rule and ruff's C901 rule allow at most 15 per function. |
| `npm run typecheck` | `tsc` on the frontend and `ty check --error-on-warning` on the backend. |
| `npm run check:secrets` | gitleaks across the git history and across the files in the repo folder, allowing the git-ignored `.env` and skipping installed packages, caches and local databases (`.gitleaks.toml`). |
| `npm install` (hooks) | Its `prepare` script runs `lefthook install`, which installs the pre-commit hook. |
| `npm run format` | Fixes the formatting: Prettier on the frontend, `ruff format` and ruff's safe fixes on the backend. |
| `npm run seed` | Asks for confirmation, then replaces all data in the local file with the sample data. `-- --yes` skips the question. `-- --yes --profile large` loads the large profile (4.11). |

Hooks:

- **Pre-commit (lefthook, `lefthook.yml`):** formats the staged files with Prettier and ruff and stages them again, then runs `npm run lint`, `npm run typecheck` and gitleaks on the staged changes. It skips the tests so it stays quick. `git commit --no-verify` skips it; CI does not.
- **CI (`.github/workflows/ci.yml`):** one job, `check`, on every push to any branch, with no secrets. It installs gitleaks (a pinned release, checked against its checksums) and scans the whole history and the files first, so a leaked secret fails the run straight away. Then it installs Node 26 and the latest uv, runs `npm ci` and `npm run check:quick`. It leaves out the end-to-end tests, which took most of each run's time, so `npm run check` on the developer's computer is the only run of them: run it before each merge.
- **Claude Code Stop hook (`.claude/hooks/check-on-stop.sh`):** when the agent finishes a turn, it runs `npm run check:quick` and sends any failure back to the agent to fix. It blocks once: when the agent is already continuing because of the hook, it lets it stop.
- **Claude Code PreToolUse hook (`.claude/hooks/block-env-edit.sh`):** blocks any edit to `.env` or `.env.*` (not `.env.example`), by the file tools or by a Bash command that writes to one.

Prerequisites: Node.js 24 or later (26 is the current LTS), uv, Google Chrome for the end-to-end tests, and gitleaks for `npm run check`. uv installs Python 3.12 if it is missing; `.python-version` names the version. The first `npm run dev` installs the Python packages through `uv run`.

## 4.13 Testing

| Layer | Tool | What it covers |
|---|---|---|
| Rules | pytest | Probability rule, expected revenue rounding, late deals, funnel counts, the 12-month window, follow-up windows, timeline order, names and initials from an email, today in the team's time zone on each side of midnight |
| API and domain modules | pytest with a temporary database | Every endpoint. Validation. Delete clean-up (R8). Pipeline moves and positions. Stage change entries. Customer promotion. Dashboard figures with a fixed date. Startup does not reload sample data after deletes. Reset. Sample data contents. Restart keeps data (a test starts a second app instance on the same file). No raw SQL: a test searches the backend source for `text(` and for string-based `execute` calls. |
| Sign-in | pytest, with tokens signed by a key made for the run | Every route but the health check refuses a request without a token; the test lists the app's routes, so it covers new ones. A token that is expired, unsigned, signed by another key or by a shared secret, from another issuer, for another audience, or anonymous is refused. A fault fetching the keys gives a 503. |
| People and search | pytest with a temporary database | Who added and last changed each kind of record, by two people, linked records included. A request can't name the person. Search by part of a name, in any case, with accented letters, `%` and `_`, and more than five matches. |
| Settings, migrations and Postgres | pytest | Development and the seed command never use `DATABASE_URL`. A missing setting is named and no value is shown. A new file, and one from before the migrations with its records kept, both match `tables.py`. The SQL written for Postgres: its column types, id counters and lock. The built app serves the frontend and refuses unknown `/api` addresses. |
| Frontend logic | Vitest | Money and date formatting, board moves and totals, timeline labels. Reading and saving the theme: light by default, an unknown value read as light, System following the device, and a `localStorage` that fails. Sending the token, renewing it once after a 401, and clearing the data at sign-out. Today in the team's time zone. |
| Components | Vitest and Testing Library | Headings set `aria-sort`. Forms show errors beside fields. The confirmation shows the impact text and focuses Cancel. Dialogs trap and return focus. Pipeline moves are announced, and a refused move is put back. The sign-in form shows each message. The user menu opens, closes and returns focus, and sets and saves the theme. The search moves by keyboard, and a slow answer never replaces a newer one. |
| End to end | Playwright Test in `e2e/`, with installed Chrome | The journeys below. |
| Manual | Checklist in section 7 | Mac, Linux and Windows, in Chrome (criterion 8) |

End-to-end journeys, in `e2e/tests/`. Every test starts signed in, unless it is about signing in. Every test fails on any console error and on any request to a host other than localhost (`e2e/fixtures.ts`), so none can reach Supabase. The criterion column refers to section 6.

| File | Journey | Criterion |
|---|---|---|
| `start.spec.ts` | Start the app, land on the Dashboard, see sample data on each section. An unknown address shows Page not found with a link back. | 1 |
| `records.spec.ts` | For organizations, contacts and deals: add, search, sort, edit and delete. Delete shows the impact text, has Cancel focused, and deletes only on Delete. Changes survive a reload. Each Edit and Delete button names its record. A deal added from the Deals page starts at New. Deleting from a record's own detail page goes back to the list with no console error. | 2 |
| `contacts.spec.ts` | Filter by lead, qualified and customer. Open a contact and follow the link to its organization and its deals. | 3 |
| `pipeline.spec.ts` | Drag a card to another column by mouse. The deals list shows the new stage and probability. Drop a card above, between and below others in its column, and reload to confirm the place. The totals change at once. Add a deal in a column. Late cards show the Late marker. | 4 |
| `pipeline-keyboard.spec.ts` | Move a card between columns and places with the keyboard alone. Space picks up, arrows move, Space drops, Escape cancels. | 4, 8 |
| `activities.spec.ts` | Log a note, call and email on a contact and on a deal. The timeline shows them newest first, with a stage change entry after a move. Each activity shows who added it, and a second person's edit shows who last changed it. The contact timeline shows the stage changes on its deals. Set a follow-up, see it on the Dashboard, mark it done, and see it leave the Dashboard. | 5 |
| `dashboard.spec.ts` | Mark a deal won. The revenue and deals-won figures change, and the funnel moves. Add a follow-up and see it. The funnel note is present. | 6 |
| `persistence.spec.ts` | Make changes, refresh, stop and start the servers, and confirm the changes are still there. Run the reset and confirm the sample data returns. | 2 |
| `keyboard.spec.ts` | One keyboard-only pass: add, edit, delete, sort, search, filter, log an activity, mark a follow-up done, move a card, search from the top bar, choose a theme and sign out. | 8 |
| `accessibility.spec.ts` | An axe scan of every page, the sign-in screen, the open user menu and the open search results finds no serious or critical violations. | 7, 8 |
| `layout.spec.ts` | At 1280 px there is no sideways scrolling. The six pipeline columns fit on the screen, and the record tables stay inside their panels. A long email breaks after the @. A page opens at its top, and Back returns to the place left. The open search results and user menu sit in front of the page and inside the window, and are never open together. | 7 |
| `performance.spec.ts` | Each screen, the five sections and the three detail pages, shows its main content within one second on the sample data. The same check on the large profile (500 deals, 1,000 contacts). | R22 |
| `smoke.spec.ts` | The health check answers `ok`, and the app opens with a main heading. | 1 |
| `theme.spec.ts` | The app opens in light mode. The user menu is on every page. Choosing Dark makes the page dark at once; after a reload and on another section it is still dark. Choosing Light brings light mode back, also after a reload. System follows the device, also when the device changes while the page is open. The page opens with no flash of the other mode. The page and panel colours match the tokens in each mode. Light mode's colours on the Dashboard and the Pipeline are the same as before dark mode was added. | 9 |
| `accessibility.spec.ts` (dark) | The same axe scans, and one of an open dialog, in dark mode. It finds no serious or critical violations, which covers colour contrast. | 9 |
| `screenshots.spec.ts` | Saves screenshots of the Dashboard and the Pipeline at 1280 px, in light and dark mode, to `docs/changes/dark-mode/`, for review by eye. | 7, 9 |
| `sign-in.spec.ts` | Signed out, every page shows the sign-in screen. A wrong password shows its message. Signing in opens the page asked for. A reload keeps the person signed in. Signing out shows the sign-in screen, and Back shows no records. Signing out in one tab signs out the other. | 10 |
| `added-by.spec.ts` | Two people add and change an organization, a contact and a deal. Each detail page shows who added it and who last changed it. | 11 |
| `search.spec.ts` | Find and open an organization, a contact and a deal by part of a name in the wrong case, by mouse and by keyboard. No match says so. | 12 |
| `built-app.spec.ts` | The built frontend, served by FastAPI on a test database. Sign in, open a record by its address, and make a change. | 13 |

**Signing in without Supabase.** The tests and ui-check use a small stand-in for Supabase Auth that runs on this computer. It makes a new signing key each time it starts, and signs in two invented people. The app checks its tokens with the same code as real ones: only `SUPABASE_URL` is different, and the app has no test mode. The tests need no real password, no internet connection and no `.env`, and they ignore any settings already in the shell. CI needs no secrets.

**Speed of the unit tests.** Every Vitest and pytest test takes under one second on the developer's computer, as CI runs on a much slower machine.

The end-to-end run starts its own backend and frontend, on ports 8010 and 5180, and the stand-in on 8030. It sets `ACCOUNTABLE_DB_PATH` to `e2e/.tmp/test.db`, rebuilds that database with the sample data, and then runs. The restart test starts a second pair on ports 8020 and 5190, with `e2e/.tmp/persistence.db`. The built app's test uses port 8040, with `e2e/.tmp/built-app.db`. `npm run dev:check` uses ports 5200, 8050 and 8051, with `e2e/.tmp/dev-check.db`. The real `data/accountable.db` and the team's database are never touched.

## 5. Design decisions

21\. **Quality checks, and one lint exception.** `npm run check` (4.12) must pass before work is done, and no rule is weakened without the owner's approval. The frontend uses TypeScript 6.0 until typescript-eslint supports TypeScript 7. The one approved exception is in `ui/Table.tsx`: the table's single delegated click handler for the links in its cells (R22) turns off jsx-a11y's `click-events-have-key-events` and `no-noninteractive-element-interactions` on that line only. The table is not interactive itself; the links are, and they work from the keyboard.

33\. **A stand-in for Supabase Auth, and no test mode.** A setting that skipped sign-in for tests could be left on by mistake. With a stand-in, the tests go through the real check, and nothing in the product can turn it off.

## 6. Acceptance criteria

Accountable works when all of these are true. Section 4.13 and section 7 check them. Which of them have been checked, and when, is in [STATUS.md](../STATUS.md).

| Criterion | Requirements | Checked by |
|---|---|---|
| 1. Someone non-technical can start Accountable with the one documented command, open it in a browser, sign in and land on the Dashboard, with sample data on every screen. | R1, R2, R3, R23, R26 | End to end: start and navigate. Manual checklist. |
| 2. Organizations, contacts (leads, qualified contacts and customers) and deals can each be added, found by searching, sorted, edited and deleted from their tables, and every change is still there after a refresh and after a restart. Deleting asks first. The reset command brings back the sample data on this computer. | R4 to R8, R18, R19 | End to end: records journey. pytest: API, delete rules, persistence and reset. |
| 3. Contacts can be filtered by status, and each record's page shows the records it's linked to. | R5, R4, R6 | End to end: status filter and detail pages. |
| 4. Dragging a deal to another column changes its stage and its probability of close, and the deals list shows both. A card dropped anywhere in a column stays there after a refresh. The totals and expected revenue change as soon as the card moves. A deal added in a column starts at that stage, and late deals stand out. | R6, R13, R14, R15, R16 | End to end: pipeline by mouse and by keyboard. pytest: move rules and positions. |
| 5. An activity or follow-up logged on a contact or deal appears in its timeline, newest first, and so does an entry for each change of stage. A contact's timeline also shows the stage changes on its deals. Follow-ups show on the Dashboard as upcoming or overdue until they're marked done. | R9 to R12 | End to end: log, timeline, follow-up, mark done. pytest: timeline order and follow-up windows. |
| 6. The Dashboard's figures match the data, and they reflect a deal marked won or a new follow-up. | R10, R17 | pytest: dashboard with a fixed date. End to end: tiles change after a deal is won. |
| 7. Every screen is sharp, modern and professional, and follows the brand. The Dashboard is visually strong, with a line chart, a bar chart and a visual of the pipeline. Someone judges it by eye, against the brand guidelines. | R20, R24 | Screenshots at 1280 px for review. Manual checklist. |
| 8. Someone has used it end to end in Google Chrome, on Mac, Linux and Windows, the way a salesperson would: every section and every action, each screen checked by eye, with no errors in the browser's console. Passing tests is necessary, but it isn't enough. | R21, R22, R23 | End to end: no console errors, speed, keyboard pass. Manual checklist on each operating system. |
| 9. The user menu on every page offers Light, Dark and System. Dark turns every section dark, including charts, dialogs and messages. System follows the device's setting. The choice is still there after a reload. Light mode stays the default. Dark mode text passes the same contrast checks, and someone judges both modes by eye against the brand. | R20, R21, R25, R29 | End to end: theme journey, axe scan in dark mode, screenshots of the Dashboard and the Pipeline in both modes. Manual checklist. |
| 10. Signed out, every page shows the sign-in screen and every API route refuses, except the health check. Signed in, everything works. | R26, R28, R29 | pytest: every route, and each kind of bad token. End to end: sign-in journey. |
| 11. Every record and activity shows who added it, and who last changed it once it has been changed. | R27 | pytest: each kind of record, by two people. End to end: added-by and activity journeys. |
| 12. Search from any page finds an organization, a contact and a deal by part of a name, in any case. | R31 | pytest: matching. End to end: search journey. Manual checklist, on Postgres. |
| 13. The built app runs on this computer the way Render runs it, signed in against Supabase, and the team uses it at its onrender.com address. | R30, R32 | End to end: built app journey. Manual checklist. |
| 14. `npm run check` passes and never touches Supabase, with or without the settings in `.env`. | R19 | The full gate, run both ways. End to end: the localhost-only guard. |

## 7. Manual check (criterion 8)

Run on each of Mac, Linux and Windows, in Google Chrome. Record the date and the result in [STATUS.md](../STATUS.md).

- [ ] `npm install`, fill in the settings, then `npm run dev`. Sign in. The Dashboard opens with sample data.
- [ ] Walk through each section and each action in R2 to R17, and R25 to R31.
- [ ] Use the keyboard alone for one pass: add, edit, delete, sort, search, filter, log an activity, mark a follow-up done, move a card, search from the top bar, choose a theme, sign out and sign in.
- [ ] Look at each screen at 1280 px and at a wider size. Check each against section 4.8.
- [ ] Open the browser console on each screen. There are no errors.
- [ ] Refresh the page, then stop and start the app. The changes are still there.
- [ ] Run `npm run seed -- --yes`. The sample data returns.
- [ ] Sign out and turn off the Wi-Fi. Signing in says it can't reach the sign-in service. Turn it back on, and signing in works.
- [ ] Check the keyboard announcements on the Pipeline with a screen reader.
- [ ] Choose Dark in the user menu. Walk through every section, open a dialog, trigger a form error, and look at the charts. Reload: it is still dark. Choose System and change the device's setting: the app follows. Choose Light: light mode is back.

The team's app, once on this computer with `npm start` and once at the onrender.com address. Both use the team's real records, so delete anything added for the check.

- [ ] The first start on a new database creates the tables and loads the sample data. A second start loads nothing.
- [ ] Sign in, open each section, then add, change and delete one of each kind of record. Each shows your name.
- [ ] Save a deal worth $100,000,000, then delete it.
- [ ] Move a card, reload, and check that it stayed.
- [ ] Search from the top bar in the wrong case, and for an accented name, such as "élan" for "Élan".
- [ ] Open a record's address in a new tab. It opens that record.
- [ ] In Supabase, sign-up is off, and the project's data API is off.
