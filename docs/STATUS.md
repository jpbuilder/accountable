The MVP is built from `docs/changes/mvp/plan.md`, Phases 0 to 9. Every automated test passes on Mac. Phase 10 (the brand check and the manual sign-off on Mac, Linux and Windows) is still to do.

## How to run Accountable

Prerequisites: Node.js 24 or later (26 is the current LTS), [uv](https://docs.astral.sh/uv/), and Google Chrome. uv installs Python 3.12 if it is missing.

First time only, in the repo folder:

```
npm install
```

Then copy `.env.example` to a new file named `.env`, and fill in the Supabase address and publishable key. The app doesn't start without them. On Windows, fill in the time zone too.

Start the app:

```
npm run dev
```

Then open http://localhost:5173. Sign in with an account that the owner added in Supabase, and it lands on the Dashboard. The first start creates `data/accountable.db` and fills it with the sample data. Stop with Ctrl+C. Changes are kept between starts.

Run the team's app on this computer, on the team's real records in Supabase. This needs all four settings in `.env`:

```
npm run build
npm start
```

Then open http://localhost:8000. Its first start on an empty database creates the tables and loads the sample data.

Reset the data on this computer to the sample data:

```
npm run seed
```

It asks first. `npm run seed -- --yes` skips the question. `npm run seed -- --yes --profile large` loads 500 deals and 1,000 contacts, for capacity checks.

Run every check: formatting, lint, types, the secret scan, then every test with the coverage check (needs gitleaks, `brew install gitleaks` on Mac):

```
npm run check
```

`npm run check:quick` skips the end-to-end tests. `npm run format` fixes the formatting. `npm test` runs only the tests (Vitest, pytest, then Playwright in the installed Chrome).

The end-to-end tests start their own servers on ports 8010 and 5180 (8020 and 5190 for the restart test, and 8040 for the built app). They sign in against a stand-in for Supabase on port 8030. They use databases in `e2e/.tmp/`, so they never touch `data/accountable.db` and can run while `npm run dev` is running.

## Done so far

- Day 2 setup: Claude Code project settings (`.claude/settings.json`) with permission rules, the `frontend-design` plugin enabled, the Playwright MCP server (`.mcp.json`), and a project `brand` skill (`.claude/skills/brand/SKILL.md`).
- Day 3 intent: `docs/intent.md` (now `docs/changes/mvp/intent.md`) refined through an interview and committed on the `mvp` branch (ca93cb7).
- Day 3 spec: `docs/spec.md` written from the intent and the tech stack, committed on the `mvp` branch (ff11821), then updated to follow option D (d04edeb).
- Day 3 mockups: four dashboard and pipeline mockups in `docs/mockups/` (`option-a` to `option-d`), each with screenshots. Option D was chosen. Committed on the `mvp` branch (d04edeb).
- Day 3 plan: `docs/plan.md` (now `docs/changes/mvp/plan.md`) gives the files that change, the phases, the risks and the proof (tests), and maps every spec ID to a phase (9f8f33c).
- Day 3 build, 23 Nov 2026, Phases 0 to 9 of the plan. Committed on the `mvp` branch (c6ec1b5).
  - Backend (`backend/app/`): the six tables, the pure rules, the record, activity, pipeline and dashboard modules, the sample data and the reset command. No raw SQL.
  - Frontend (`frontend/src/`): the app shell, the Organizations, Contacts and Deals pages with their forms and detail views, the Pipeline board (mouse and keyboard), and the Dashboard as in option D.
  - Tests: 291 pytest tests, 100 Vitest tests and 59 Playwright tests (the journeys in plan 4.3, axe scans, the 1280 px layout check, the keyboard-only pass and the speed check), after the review fixes below. All pass on Mac with Chrome 157.0.8103.79 and Playwright 1.65.1 (pinned).
  - Speed (R22), measured by `performance.spec.ts`: every screen, including the three detail pages, shows its main content in under 0.25 s with the sample data and under 0.5 s with 500 deals and 1,000 contacts.
  - `AGENTS.md` gained a Tests section: run `npm test` before calling a piece of work done, and how to run each part (c6ec1b5).
- Day 3 review, 23 Nov 2026, against `docs/REVIEW.md`: 2 Important findings, both fixed and committed on the `mvp` branch with the policy itself.
  - Deleting a record from its own detail page asked the server for it again on the way back to the list. The 404 showed as a console error (criterion 8). The page now skips the deleted record's queries (`refreshAfterDelete` in `api.ts`). A Vitest test per page and an e2e journey per record type cover it.
  - This file said the build was not committed, and did not mention the `AGENTS.md` change.
- Day 3 review fixes, 23 Nov 2026: the review's Minor findings, fixed and committed on the `mvp` branch. Each fix has a test. The frontend tests and the two-moves test were also run on the code before the fixes, and failed there.
  - Pipeline: only the reply to the latest move replaces the board, never during a drag, and moves that overlapped end with a fetch of the server's board (`save` in `Pipeline.tsx`).
  - Backend: write requests take turns (`write_transaction` in `db.py`), so a request's reads cannot see another's half-done work, such as two moves at once leaving a gap in a column.
  - A deal added at Won or Lost closes today unless a date is set, and at Won its main contact becomes a customer. So does a won deal's new main contact. The deal form shows today for Won or Lost until a date is typed. This reverses a build test that said adding at Won does not promote; spec R14 and decision 15 now say so.
  - A form shows a server error for a field it does not have, such as a deleted contact, as its own message.
  - Mark done on the Dashboard and Done on the timeline say so when the save fails; the Dashboard box unticks.
  - Contact and organization edits send only the fields that changed.
  - Ids too large to exist get a 422 that names the field; so do impossible activity dates. A bad date and time gets "Enter a real date and time."
  - An address such as `/deals/abc` shows the not-found page without asking the server.
  - After a delete, focus goes to the start of the page's content.
  - The database path keeps `?` and `%` as part of the file name.
  - The API refuses a Host other than `localhost` or `127.0.0.1` (DNS rebinding).
  - Docs and proof: `plan.md` and `spec.md` match the build (status, `httpx2`, `ui/Field.tsx`, the Dashboard's bar and funnel, `timeline_order`, the port variables, the link indexes, the restart test's database). New tests cover the refused-move rollback, the arrow-key announcement, the USD table headings and the detail pages' speed.
- Day 3 merge, 23 Nov 2026: the `mvp` branch was merged into `main` (a fast-forward to 293d1dc) and deleted, so the commits listed above are now on `main`.
  - Ed's 11 commits from `origin/main` were then merged (b5ced4d), with no conflicts. They change only `README.md`, three files in `course/` and `community_contributions/`, not the app.
  - `npm test` on the merged `main`, 24 Nov 2026: all pass (Vitest 100, pytest 291, Playwright 59).
- Day 3 finish, 24 Nov 2026: ideas for later recorded below, and `main` pushed to the fork, `jpengx18/accountable` (remote `fork`). Sharing the documents in a pull request is optional and was skipped.
- Day 4 docs, 26 Nov 2026, on the `harness` branch. No code changed.
  - `docs/intent.md` and `docs/plan.md` moved to `docs/changes/mvp/`. Each change now has a folder `docs/changes/<branch name>/` with its own intent and plan.
  - `docs/spec.md` rewritten to describe the product as it is today, and to be the authority over any change's intent. It now has the problem statement, a "Not in Accountable yet" list, the acceptance criteria (section 6), the end-to-end journeys (4.13), and the details from "Decisions made during the build" below. The R, section and decision numbers are unchanged, because the code refers to them.
  - `AGENTS.md`: read `docs/spec.md` first, and only the current branch's change folder. `docs/REVIEW.md`: a pass that flags code `docs/spec.md` doesn't describe, and the plan's new path.
  - `npm test`: all pass (Vitest 100, pytest 291, Playwright 59).
- Day 4 standards, 28 Nov 2026, on the `harness` branch: `docs/STANDARDS.md`, written by the project owner. `AGENTS.md` points to it, and `docs/REVIEW.md` has a pass that checks each change against it.
  - Revised at the owner's request: tool names from outside this project removed; ADRs and README edits replaced by spec section 5 and "leave `README.md` as it is"; the sections on AI features, regulated healthcare, infrastructure, observability and adoption removed; a "Rules for this repository" section added from `TECH_STACK.md` and the spec, plus a test that fails without the fix for every bug fix. The AI section can come back with the AI Copilot in Week 2.
  - `npm test`: all pass (100, 291, 59).
- Day 4 checks, 29 Nov 2026, on the `harness` branch: `npm run check`, `npm run check:quick` and `npm run format` (spec 4.12). `AGENTS.md` now says to run `npm run check`.
  - Tools: Prettier, ESLint (recommended JavaScript, typescript-eslint, React Hooks and jsx-a11y rules, complexity 15), ruff (format, default rules and C901 at 15), `tsc`, ty with warnings as errors, gitleaks (`.gitleaks.toml`, which allows the git-ignored `.env`), and coverage of at least 80% for Vitest and pytest.
  - The frontend moved from TypeScript 7.0 to 6.0, because typescript-eslint does not yet support 7.
  - Fixes, with no rule weakened: `build_sample_data` split into helpers (the sample data is byte for byte the same); refs no longer read or written during render (`useEffectEvent`, lazy state); the delete dialog's state starts fresh on each open instead of being reset in an effect; the deal form's `submit` split into helpers; the backend's ty errors (a missing inserted id now raises a clear error).
  - Approved by the owner: a one-line jsx-a11y exception for the table's delegated link handler in `ui/Table.tsx` (spec decision 21), and the copy fix "Its 1 deal stays" when deleting a contact, with a test that fails without it.
  - Tests: Vitest 100 to 222, pytest 291 to 293. Frontend coverage 85/75/82/86% to 98/95/99/99% (statements, branches, functions, lines); backend 98%.
- Day 4 hooks, 29 Nov 2026, on the `harness` branch (spec 4.12):
  - A lefthook pre-commit hook (`lefthook.yml`): formats the staged files and stages them again, then lint, types and gitleaks. No tests. `npm install` installs it through the `prepare` script; lefthook's own install script is left unapproved (STANDARDS.md 10).
  - A Claude Code Stop hook that runs `npm run check:quick` and sends a failure back once, and a PreToolUse hook that blocks edits to `.env` (`.claude/hooks/`, registered in `.claude/settings.json`).
  - Tested: the pre-commit hook on staged test files (formatted and staged again; a lint error stops it), its gitleaks command in a throwaway repo (a staged fake token fails it); the Stop hook with a failing check, a passing one and `stop_hook_active`; the `.env` hook with 12 sample tool calls and two live attempts.
- Day 4 CI, 29 Nov 2026, on the `harness` branch: `.github/workflows/ci.yml`, one job named `check` (spec 4.12). gitleaks 8.30.1 runs first, then `npm run check`; the Playwright HTML report (new, in `e2e/.tmp/playwright-report/`) is uploaded when a run fails. Actions: checkout v7, setup-node v7, setup-uv v10.4.0, upload-artifact v7. The first run on the fork, for d13497a, passed in about 3.5 minutes.
- Day 4 improve, 29 Nov 2026, on the `harness` branch: `docs/IMPROVE.md`, the step that improves the harness after each change's review fixes and before its merge. `AGENTS.md` points to it.
- Dark mode, 30 Nov 2026, on the `dark-mode` branch, from `docs/changes/dark-mode/plan.md` Phases 1 to 7 (R25). Committed as `9f39c58`.
  - Phase 1 first: `theme.spec.ts` pinned the computed colours of light mode (Dashboard, Pipeline, Deals table, the dialogs, the button hovers and the charts) on the unchanged code, and still passes after the change.
  - Every colour is now a token in `tokens.css`, with a `:root[data-theme='dark']` block for the dark values and `color-scheme` in each mode. `global.css` and the Dashboard use tokens only. The one exception is the Dashboard's fallback table of light chart colours, used when no CSS is loaded; a unit test checks that it matches `tokens.css`.
  - `theme.ts` reads, saves and applies the choice (`localStorage['accountable-theme']`); the script in `index.html` sets `data-theme` before the page paints. The Dark mode switch sits at the foot of the sidebar. The Recharts charts read the tokens again when the mode changes.
  - Error text and failure messages use the new `--alert-text` token, as the Late label does; spec 4.8's table now says so. The "+ Add deal" button in a pipeline lane keeps Midnight text on its Sea Mist fill, so it stays readable in dark mode. Checkboxes and radio buttons take `--cerulean-ink`, which is the same colour as before in light mode.
  - Tests: Vitest 222 to 240, pytest 293, Playwright 59 to 79 (the theme journey and the dark axe pass), plus 4 screenshot tests that run only with `SAVE_SCREENSHOTS=1`. `npm run check` passes. Frontend coverage 98/95/99/99%.
  - Screenshots of the Dashboard and the Pipeline in both modes are in `docs/changes/dark-mode/`.
  - Review, 1 Dec 2026, against `docs/REVIEW.md`: 1 Important finding and 4 nits, all fixed. Important: spec 4.9 didn't describe the list search fix (`df7e4b6`). Nits (`39d3e22`): `--stage-won` and `--cerulean-ink` copied hex values instead of using `var()`, spec 4.8 gave Cerulean ink and Raspberry dark the wrong uses, and `plan.md` didn't list the search fix.
  - Checks caught: `npm run check` passed once after the build, then failed on a later run with the list search race below.
  - Improve, 2 Dec 2026, from `docs/IMPROVE.md`: `AGENTS.md` now asks for spec.md and plan.md to be updated with any fix outside the plan; `docs/REVIEW.md`'s Bugs pass checks for delayed work landing after a newer action; `docs/IMPROVE.md` records each review in STATUS.md, so later rounds can find repeats.
  - Fixed, 1 Dec 2026: two flaky end-to-end failures from list search. A search still waiting out its 150 ms pause could land after a click had opened a record, and send the page back to the list. The search box now passes its text on as soon as it loses focus. `useListState` also builds each address update on the one before it, so clearing a search and sorting in one go keeps both. Vitest is now 242.
- Subagents, 28 Dec 2026, on the `subagents` branch: two project subagents in `.claude/agents/`, both on Sonnet. `reviewer` reviews a branch or commit against `docs/REVIEW.md` and reports by severity; a PreToolUse hook (`.claude/hooks/reviewer-read-only.sh`) lets its Bash run only commands that read, searches included. `ui-check` opens the running app with the Playwright MCP server, screenshots each page into the git-ignored `.playwright-mcp/` (`.mcp.json` now sets `--output-dir`) and checks it against the brand skill and the spec. Tried on the Dashboard, the Pipeline and commit `4458108`: no problems found, 3 nits on that commit; the reviewer's run showed the hook splitting on `|` inside quotes, now fixed.
- Quicker CI, 28 Dec 2026, on the `subagents` branch: `.github/workflows/ci.yml` runs `npm run check:quick` instead of `npm run check`, so CI leaves out the end-to-end tests (spec 4.12). The Playwright report upload, which only the end-to-end tests needed, is gone, and the job's timeout is down from 30 to 15 minutes. The end-to-end tests now run only in `npm run check` on the developer's computer, before each merge (`AGENTS.md`).
- Spec split, 28 Dec 2026, on the `multi-user` branch: `docs/spec.md` is now a short summary with an index, and the detail is in one file per product area in `docs/specs/`. The text was moved, not rewritten, and the R, section and decision numbers are unchanged. `AGENTS.md` and `docs/REVIEW.md` now cover the area files.
- Spec for sign-in, search and the user menu, 28 Dec 2026, on the `multi-user` branch: `docs/spec.md` and the area files describe the product with this change, before it is built. New area files: `sign-in.md` and `search.md`. New requirements R26 to R32, sections 4.14 and 4.15, decisions 25 to 33 and criteria 10 to 14. No code has changed yet, so "How to run Accountable" above still describes the app as it is.
- Phase 1 of the `multi-user` plan, 28 Dec 2026: sign-in and the database. Everyone signs in, every record says who added and last changed it, and "today" follows the team's time zone. The tables come from migrations, and an existing local file keeps its records. The built app, the Postgres engine and `render.yaml` are ready. `npm run check` passes, also with false settings in the shell: Vitest 328, pytest 564 at 98% coverage, Playwright 88 with 4 screenshot tests skipped. The backend was also tried on a scratch Postgres 14 on this computer. The built app was checked against Supabase on 28 Dec 2026: the first start made the tables and loaded the sample data, a second start loaded nothing, and one of each kind of record was added, changed and deleted, including a $100,000,000 deal. A card moved by keyboard stayed after a reload; moving one with the mouse wasn't confirmed there. That check found that `npm start`, `npm run dev` and `npm run seed` never received the settings file's values, because `node --run` ignores `--env-file`. They now start the command from Node itself, with tests in `test_settings.py`. Still to do: the owner turns off the project's data API, which is on but has no access to the records.
  - Fixed after phase 1, from the ui-check of every page signed in: a page opened at the scroll position of the page before it, the Contacts table was wider than its panel at 1280 px, and a long email broke inside a word. All three were there before this change. `layout.spec.ts` now covers them.
- Phase 2 of the `multi-user` plan, 29 Dec 2026: search. A top bar on every page has a search box that finds organizations, contacts and deals by part of their name (R31). The search boxes above the tables now match accented letters in any case on SQLite too. `npm run check` passes: Vitest 356, pytest 646 at 98% coverage, Playwright 103 with 4 screenshot tests skipped. The matching was also tried on a scratch Postgres 14, and Supabase's language setting handles accented letters the same way. Not yet tried: the search in the team's app on Supabase, which the check in the Finish step covers. Known limit: on SQLite, a search text over about 50,000 characters gives an error.
- Phase 3 of the `multi-user` plan, 29 Dec 2026: the user menu. The initials button in the top bar opens a menu with the person's name, email, theme and Sign out (R29). The theme is Light, Dark or System (R25), and the Dark mode switch is gone from the sidebar. `npm run check` passes: Vitest 384, pytest 646 at 98% coverage, Playwright 121 with 4 screenshot tests skipped. ui-check went through every page in both modes and found nothing broken. One small point is open: where scrollbars always show, the search results' scrollbar squares off the panel's right corners.
  - Fixed in phase 3, a bug from phase 2: Tab from the search box lost focus when the results were long enough to scroll, because Chrome stops on a scrolling panel. `layout.spec.ts` now covers it.
- Finish of the `multi-user` plan, 29 Dec 2026. `render.yaml` has its region (`virginia`, nearest the Supabase project in us-east-1) and time zone (`America/New_York`). `TECH_STACK.md` describes Supabase and Render.
  - Checks: `npm run check` passes with the settings file in place, on a fresh copy without it, and on that copy with false settings in the shell: Vitest 393, pytest 730 at 98% coverage, Playwright 121 with 4 screenshot tests skipped.
  - Supabase, with `npm start`: signed-out requests are refused; search matched the database in any case, in about 0.15 seconds; the user menu and the three themes worked; every section showed all its records in under a quarter of a second. Nothing was changed: the records' fingerprints were the same before and after. An accented name wasn't tried in the app there, as the sample data has none.
  - Review against `docs/REVIEW.md`, by the reviewer subagent: 1 Important finding and 5 nits, all fixed. Each code fix has a test that fails without it.
    - Important: an unencoded `@` in the database password put part of it in the host, which `npm start` prints. `settings.py` now refuses an address with more than one `@` or no user name.
    - A signed-out request whose body isn't UTF-8 got a 400. It gets a 401 (`auth.py`).
    - Signing out offline, with a token that had run out, could be undone by a reload for about 30 seconds. It now takes effect at once (`auth.ts`).
    - Someone else signing in from another tab left the first person's records on screen. Every page now starts afresh (`App.tsx`, `auth.ts`).
    - Lines in this file were out of date, and `sign-in.md` said one thing twice.
  - The checks caught: the restart test failed once with a 502, because Vite reloaded the open page before the new backend was up. The test now leaves the page first (`persistence.spec.ts`). Two checks at once in one folder failed on the shared coverage folder, and the end-of-turn hook failed twice on a file another agent was half way through changing.
  - Improve, from `docs/IMPROVE.md`: `AGENTS.md` now covers stale lines in the docs, running one check at a time, and end-to-end tests that fail only sometimes. `docs/REVIEW.md`'s Security pass checks badly written secrets.
  - Open, for the owner: whether to turn on Row Level Security, a second lock on the tables besides the data API being off.
- Independent review of `multi-user`, 30 Dec 2026, in `docs/INDEPENDENT_REVIEW.md`: 2 Important findings and 2 on readability. It came after `main` was merged and pushed at `7c3f411`, so its fixes go on top.
  - An old link could open a newer record on SQLite, because deleting the newest record freed its id. An old tab could also change or delete the wrong one. Migration 0003 stops it, and keeps every record. The new tests fail without it.
  - A database from the course's `week1day5-end` can't start here. No migration was written: that is a separate version of the app. `architecture.md` now says to keep the databases apart.
  - Search worked out a result's group from its address. Each group now holds its own results (`SearchAll.tsx`).
  - The four record forms repeated the steps of saving. They now share `ui/useSave.ts`, with nothing changed on screen.

## Decisions made during the build

- Spec 4.4: `probability_after_stage_change` takes `(requested, new_stage)`. The stored probability was never used, so it was removed (plan Phase 1). Spec 4.13 now points at the journey list in plan 4.3.
- The backend dev dependency is `httpx2`, not `httpx`. Starlette's test client asks for it and warns about `httpx`.
- `ui/Field.tsx` holds the labelled field and the form checks. Four forms share it, which passes the "third case" rule in decision 20.
- Pipeline keyboard moves use dnd-kit's keyboard sensor for Space, Space and Escape. Each arrow key moves the card one place or one column on the board itself (`keyboardTarget` in `board.ts`), and the move is announced in a dnd-kit live region. Moving by pixel offsets put cards in the wrong place after a column change.
- The stacked bar and the funnel on the Dashboard are sized blocks, as in option D. The line and bar charts are Recharts. Every chart has a table for screen readers.
- No React `<StrictMode>`: the app is served in development mode (decision 13), where StrictMode renders everything twice.
- Links in table cells are plain links, opened by one handler on the table. This keeps the 1,000-contact table fast.
- The search box keeps its own text and updates the address after 150 ms. Without this, fast typing lost letters.
- The Dashboard's large figures shrink from 40 px on narrower screens so seven-figure amounts fit at 1280 px.
- Sample deal values run from $3,000 to $60,000, close to the scale of the option D mockup.
- After a delete, the deleted record's own detail and timeline queries are marked stale but not fetched. A later visit to the address asks the server again and shows "not found".
- Write requests take turns in one process instead of starting SQLite's transaction with BEGIN IMMEDIATE, which would need raw SQL (decision 14). The app runs as one process.
- Adding a deal at Won counts as winning it (R14). The build first read R14 literally, as moves only; the review showed this left the Dashboard's revenue and the contact's status out of step with the deal.

## Still to do (Phase 10 and checks tests cannot cover)

- Run `npm install`, `npm run dev` and `npm test` on Linux and Windows (plan Phase 0 and Phase 9). Only Mac has been checked.
- After the merge, on the `multi-user` change: the owner creates the Render service, enters the three Supabase settings and goes through the manual checklist at the onrender.com address (plan, Finish step 5).
- The manual checklist in spec section 7, by a person, in Chrome on Mac, Linux and Windows. Record the date and the result here.
- Judge each screen by eye against option D and the brand (criterion 7), in light and dark mode (criterion 9).
- Check the keyboard announcements on the Pipeline with a screen reader on each operating system.

## Ideas for later

- Retain and grow relationships.
- Automate administrative work.
- Provide visibility into business performance.
- Make the experience visually rich, not purely textual.
- Show each user a journey through the app's features.
- Tempt the user to close actions: finish follow-ups and win deals.
