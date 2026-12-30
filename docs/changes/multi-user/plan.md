# Plan: sign-in, search and a user menu

This plan builds [intent.md](intent.md). The spec already describes the result: [docs/spec.md](../../spec.md) and its area files, mainly [sign-in.md](../../specs/sign-in.md), [search.md](../../specs/search.md), [running.md](../../specs/running.md) and [architecture.md](../../specs/architecture.md). Where this plan and the spec differ, the spec is right.

## 1. Files that change

Six parts. Each file belongs to one part for the whole change, so a different agent can build each part and no two edit the same file. A part that needs something in another part's file asks for it; the agreements below cover what is known now. A path that isn't in any table doesn't change. If one has to, add it to the table of the part it belongs to first.

### Part A: Data and API

The tables, the migrations, who did what, today, and the search endpoint.

| File | Change |
|---|---|
| `backend/app/db.py` | A Postgres engine beside the SQLite one. `migrate()` in place of `create_tables()`. A `lower` for SQLite that handles every letter. The Postgres advisory lock in `write_transaction` and around `migrate()`. |
| `backend/app/migrations/env.py`, `script.py.mako`, `versions/0001_first_tables.py`, `versions/0002_people.py`, `0003_ids_are_never_used_again.py` (new) | 0001 makes the tables as they are today. 0002 adds `people` and the `created_by` and `updated_by` columns. A local file from before the migrations is marked as having 0001, then gets 0002. |
| `backend/app/crm/tables.py` | `people`, the two columns on four tables, and `BigInteger` for `value_cents`. |
| `backend/app/crm/people.py` (new) | Saves a person's row with each write. Adds the names to what is read. |
| `backend/app/crm/search.py` (new) | The top bar's search. |
| `backend/app/crm/rules.py` | `person_name`, `initials` and `today_in(zone)`. |
| `backend/app/crm/records.py`, `activities.py`, `pipeline.py` | Every write takes the person and sets `updated_by` wherever it sets `updated_at`. Reads return the names. A column is renumbered in one `UPDATE`. |
| `backend/app/crm/schemas.py` | `created_by` and `updated_by` on what is returned, and the search results. |
| `backend/app/crm/routes.py` | The sign-in check on the whole router. Passes the person to each write. `get_today` in the team's time zone. `GET /api/search`. |
| `backend/app/crm/seed.py` | The "Sample data" person, the Postgres id counters, and today in the team's time zone. The command still opens only the local file. |
| `backend/tests/conftest.py` | A signed-in client, a second person's client, a signed-out client, and a migrated database copied for each test. Blocks connections to other computers. |
| `backend/tests/test_people.py`, `test_search.py`, `test_migrations.py`, `test_postgres.py` (new) | See Proof. |
| `backend/tests/test_rules.py`, `test_schema.py`, `test_startup.py`, `test_reset.py`, `test_seed.py` | The new rules, and `migrate()` in place of `create_tables()`. |
| `backend/tests/test_delete.py`, `test_pipeline.py` | One test in each calls a write function directly, so it now passes the person. |

### Part B: Sign-in check and running

The settings, the token check, the built app and Render.

| File | Change |
|---|---|
| `pyproject.toml`, `uv.lock` | `alembic`, `psycopg[binary]` and `pyjwt[crypto]`. |
| `backend/app/settings.py` (new) | Reads and checks the settings. An error names the setting and never shows its value. |
| `backend/app/auth.py` (new) | `Person`, the token check, the 401 and 503 answers, and `GET /api/me`. |
| `backend/app/main.py` | Takes the settings and the engine. Runs `migrate()` at startup. `/config.json`. Render's host name. Turns off FastAPI's own documentation pages. |
| `backend/app/serve.py` (new) | The built app: Postgres, the files in `frontend/dist`, and `PORT`. |
| `package.json` | `build`, `start` and `dev:check`. `dev:api` and `seed` read the settings file when there is one. The description no longer says "for one person". |
| `render.yaml`, `.env.example` (new) | The Render service, with no secret values. The setting names, with no values. |
| `backend/tests/tokens.py` (new) | Makes a signing key for the run, and signs tokens for invented people. |
| `backend/tests/fake_auth.py` (new) | The stand-in for Supabase Auth: password sign-in, renewal, sign-out and public keys, on localhost only. |
| `backend/tests/test_auth.py`, `test_settings.py`, `test_serve.py` (new) | See Proof. |

### Part C: Frontend frame

Signing in, the top bar, the search box, the user menu, the theme, and all the styles.

| File | Change |
|---|---|
| `frontend/package.json`, `package-lock.json` | `@supabase/auth-js`. |
| `frontend/vite.config.ts` | Forwards `/config.json` as well as `/api`. |
| `frontend/index.html`, `frontend/src/theme.ts` | The System theme, also before the first paint. `useTheme()` still gives the mode on screen, light or dark, so the Dashboard's charts don't change. |
| `frontend/src/auth.ts` (new) | Loads `/config.json`. Signs in and out, and gives the token. |
| `frontend/src/api.ts` | The token on every request, one renewal after a 401, `useMe()`, the search call and the new fields. |
| `frontend/src/main.tsx`, `App.tsx` | Show the sign-in screen or the app. Clear the stored data on signing out. Open each page at its top (found by ui-check). |
| `frontend/src/pages/SignIn.tsx` (new) | The sign-in screen. |
| `frontend/src/ui/AppShell.tsx` | The top bar in, the Dark mode switch out. |
| `frontend/src/ui/TopBar.tsx`, `SearchAll.tsx`, `UserMenu.tsx` (new) | The top bar, the search box and the user menu. |
| `frontend/src/ui/useSave.ts` (new), `ActivityForm.tsx`, `pages/Organizations.tsx`, `Contacts.tsx`, `Deals.tsx` | The steps of saving, shared by the four record forms, from the independent review. |
| `frontend/src/styles/tokens.css`, `global.css` | The floating panel tokens, and the styles for every new piece, `AddedBy` included. |
| `frontend/src/test/render.tsx`, `setup.ts` | A signed-in person by default. |
| `frontend/src/auth.test.ts`, `api.test.ts`, `pages/SignIn.test.tsx`, `ui/TopBar.test.tsx`, `ui/SearchAll.test.tsx`, `ui/UserMenu.test.tsx` (new) | See Proof. |
| `frontend/src/App.test.tsx`, `theme.test.ts`, `ui/AppShell.test.tsx` | Signed in and signed out, System, and the frame without the switch. |

### Part D: Frontend records

Who added it, and the team's today, on the record pages.

| File | Change |
|---|---|
| `frontend/src/ui/AddedBy.tsx` and `AddedBy.test.tsx` (new) | "Added by … on …" and "Last changed by … on …". |
| `frontend/src/ui/Timeline.tsx` | Who added each activity, and who last changed it. |
| `frontend/src/pages/Organizations.tsx`, `Contacts.tsx`, `Deals.tsx` | `AddedBy` on the detail pages. |
| `frontend/src/ui/Email.tsx` and `Email.test.tsx` (new), `pages/Contacts.tsx` | An email breaks after the @, so the Contacts table fits its panel (found by ui-check). |
| `frontend/src/pages/Deals.tsx`, `Pipeline.tsx`, `frontend/src/format.ts` | `todayIso` takes the team's time zone. |
| `frontend/src/format.test.ts`, `board.test.ts`, `ui/Timeline.test.tsx`, `ui/ActivityForm.test.tsx`, `pages/Organizations.test.tsx`, `Contacts.test.tsx`, `Deals.test.tsx`, `Pipeline.test.tsx`, `Dashboard.test.tsx` | The new fields in their sample records, and tests for the changes above. |

### Part E: End-to-end tests and ui-check

| File | Change |
|---|---|
| `e2e/playwright.config.ts` | Starts the stand-in for Supabase Auth on port 8030, and points both servers at it. |
| `e2e/fixtures.ts` | Every test starts signed in. The restart test's servers use the stand-in too. |
| `e2e/dev-check.mjs` (new) | What `npm run dev:check` runs: the app, the stand-in and a scratch database, on ports of their own. |
| `e2e/tests/sign-in.spec.ts`, `added-by.spec.ts`, `search.spec.ts`, `built-app.spec.ts` (new) | See Proof. |
| `e2e/tests/theme.spec.ts`, `accessibility.spec.ts`, `screenshots.spec.ts`, `keyboard.spec.ts`, `layout.spec.ts`, `activities.spec.ts`, `persistence.spec.ts` | The user menu in place of the switch, the new screens, who added an activity, and the restart test signed in. The three faults ui-check found, in `layout.spec.ts`. |
| `.claude/agents/ui-check.md`, `.claude/launch.json` | Use `npm run dev:check` and its invented person. Tools to type and fill in a form. Check the sign-in screen, the search and the user menu. |

### Part F: Documents

The lead agent does this part, merges the others and runs the full gate.

| File | Change |
|---|---|
| `docs/spec.md`, `docs/specs/*.md` | Only where the build shows the spec needs it, in the same piece of work. |
| `docs/TECH_STACK.md`, `docs/STATUS.md` | The stack with Supabase and Render. How to set up and run the app, and what's done. |
| `docs/changes/multi-user/plan.md` | Any file added to a part. |
| `AGENTS.md`, `docs/REVIEW.md`, `docs/IMPROVE.md` | What this change taught, from `docs/IMPROVE.md`. |

### What the parts agree on

Settled before anyone starts, so parts can be built side by side.

| Agreement | Written by | Used by |
|---|---|---|
| `Person(id, email)` and `current_person`, in `auth.py` | B | A |
| `Settings` on `app.state.settings`, read at startup and not on import: `supabase_url`, `publishable_key`, `timezone`, `database_url` | B | A |
| `create_app(settings=None, engine=None, load_sample_data=True)` | B | A's `conftest.py` |
| `migrate(engine)`, `make_engine()` and `make_postgres_engine(url)`, in `db.py` | A | B |
| `person_name`, `initials` and `today_in`, in `rules.py` | A | B |
| `sign_token(person, **claims)`, in `tokens.py` | B | A |
| `GET /api/me`: `name`, `initials`, `email`, `timezone` | B | C |
| `created_by` and `updated_by`: a name, or null for "Not recorded" | A | C, D |
| `GET /api/search`: `organizations`, `contacts` and `deals`, each with `results` and `more` | A | C |
| `useMe()` in `api.ts`, and the CSS class `added-by` | C | D |
| The labels in the spec's Screens sections, such as "Search Accountable" | C, D | E |
| The stand-in's command, port setting and two invented people | B | E |

### New dependencies

| Package | Why it's needed |
|---|---|
| `psycopg[binary]` (LGPL-3.0) | SQLAlchemy can't reach Postgres without a driver. We use it unchanged, which its licence allows. |
| `alembic` (MIT) | `create_all` never changes a table that exists, and the team's data has to survive later changes. Its operations need no raw SQL. |
| `pyjwt[crypto]` (MIT) | Checks the token's signature. `docs/STANDARDS.md` rules out writing our own cryptography. |
| `@supabase/auth-js` (MIT) | Keeps and renews the session, across tabs too. It is the sign-in part of `supabase-js`, without the parts we don't use. |

Search, the user menu, System and the time zone need nothing new.

## 2. Order of work

Each phase ends with its tests written and `npm run check` passing on the branch, with every part merged. Each agent works in its own worktree and commits only its own part's files.

### Phase 1: sign-in and the database

| Step | Parts | Work |
|---|---|---|
| 1 | B | The Python packages, `settings.py`, `tokens.py`, the token check in `auth.py`, and the new `create_app`, so that A has something to build on. Nothing is closed yet. |
| 2 | A, then B | A: 0001, `migrate()`, and the names and time zone rules. B: `main.py` calls `migrate()`. Then A takes out `create_tables()`. Every existing test still passes, which is the safety net for what follows. |
| 3 | A, B, C side by side | A: 0002, people, the writes, today, the sign-in check on the router, and the Postgres points in Risks. B: `/api/me`, `/config.json`, `serve.py`, the stand-in, the scripts and `render.yaml`. C: `auth.ts`, `api.ts` and the sign-in screen. |
| 4 | D, E side by side | D: `AddedBy`, the timelines and the team's today. E: signs in every existing journey, then adds the sign-in, added-by and built app journeys. |

In step 3, the app doesn't work in the browser until A, B and C are all in, so those three are merged together. The end-to-end tests pass again at the end of step 4. Signing out works in `auth.ts` from here, and gets its button in Phase 3.

**Check with the owner, at the end of Phase 1.** Run `npm start` against Supabase and go through the manual check for the team's app (spec section 7), apart from search. This comes early because the automated tests don't run on Postgres. The first start creates the tables and loads the sample data in the team's database, so it waits for the owner's go-ahead.

### Phase 2: search

1. A: `search.py`, its results and `GET /api/search`. Side by side, C: the top bar with the search box, and the floating panel.
2. E: the search journey, and the axe and layout checks with the results open.

### Phase 3: the user menu

1. C: the user menu with the name, the email, the theme and Sign out. System in `theme.ts` and `index.html`. The Dark mode switch goes.
2. E: the theme, keyboard and accessibility journeys through the menu, and signing out. Then update ui-check and run it on every page, in light and dark mode.

### Finish

1. F: `STATUS.md`, `TECH_STACK.md`, and a read of the spec against what was built.
2. `npm run check`, with the settings file in place and without it.
3. `npm start` against Supabase again, now with search and the menu.
4. The review (`docs/REVIEW.md`), its fixes, then `docs/IMPROVE.md`.
5. After the merge, the owner creates the Render service and goes through the same manual check at the onrender.com address.

### What the owner does

| Before | What |
|---|---|
| Phase 1 starts | Approve the four packages. |
| Phase 1, step 4 | Put `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in the settings file, to try the app by hand. |
| The Phase 1 check | Choose the team's time zone. Add `ACCOUNTABLE_TIMEZONE`, and `DATABASE_URL` from Supabase's Connect dialog (Session pooler). Turn off the data API in Supabase. Give the go-ahead for the first start. |
| The merge | Say which region the Supabase project is in, for `render.yaml`. Render can't change it later. |
| After the merge | Create the Render service, enter the three Supabase settings, and add the team in Supabase. |

## 3. Risks

### Postgres isn't SQLite

Each of these would pass every SQLite test and fail for the team. Part A handles them in Phase 1, `test_postgres.py` checks the SQL, and the check with the owner proves them.

| Risk | What we do |
|---|---|
| A deal over about $21 million doesn't fit in Postgres's usual integer. The app allows $100 million. | `value_cents` is a `BigInteger`. |
| The sample data sets its own ids, so the first record added afterwards fails as a duplicate. | Move each table's id counter past the ids it used. |
| Render runs the old and new versions together during a deploy. The lock that makes writes take turns works only inside one process. | An advisory lock in Postgres, for writes, migrations and loading the sample data. |
| Renumbering a column updates one card at a time, and each is now a trip across the network. | One `UPDATE` for the column. |
| Connections drop when the database restarts or sits idle. | Test each connection before use, and keep a small pool. |
| The connection could be made without encryption. | Require it, whatever the address says. |

### Security

- **A route left open.** The check is on the whole router, and a test walks every route the app has, so a new one is covered.
- **Test sign-in reaching the real app.** The app has no test mode. The stand-in lives in `backend/tests/`, makes a new key each time it starts, and listens only on this computer.
- **The team's data changed by accident.** The command decides the database, not a setting. The seed command and `npm run dev` have no code that opens Postgres. `npm start` does change the team's records, so it prints the database's host when it starts.
- **Supabase's data API.** The publishable key is public, and this API could serve tables to anyone who has it. On 28 December 2026 it gave no access to new tables in this project. The owner also turns it off.
- **Sign-up is off only in Supabase's settings.** It was off on 28 December 2026. If it were turned on, anyone could join and see everything. The manual check looks again.
- **A removed person** keeps access until their token runs out, usually within an hour. Accepted (decision 25).
- **The session is in `localStorage`**, where a script injected into the page could read it. React escapes all record text, and the app loads no scripts from elsewhere.

### The build

- **Parts drifting apart.** The agreements above come first, and parts merge at the end of each step, not the end of the change.
- **Light mode or dark mode changing by accident.** `theme.spec.ts` pins the colours of both. Those checks must pass without being edited; only how the test chooses a theme changes.
- **Late work landing after a newer action**, which has caused a bug on both changes so far. Here it could be a slow search answer, or a request that finishes after signing out and puts records back. Each has a test.
- **Slow unit tests.** Migrating a database for each of about 300 tests would add up. They copy one that is already migrated. The key for signing is made once per run.
- **Settings in the developer's shell or settings file changing a test.** The test commands never read the file, and the fixtures set every setting themselves.
- **An existing local file.** `migrate()` changes the developer's own data. A test runs it on a file from before this change and compares every record.

### Running it

- **The free plans pause.** Render sleeps after 15 minutes and takes about a minute to wake. Supabase pauses a project left unused for about a week.
- **A small server:** a tenth of a processor and 512 MB. The one-second rule (R22) is tested on this computer, and the manual check records what the web app does.
- **Render's build needs both Node and Python.** Its documentation says one service has both. The first deploy proves it.
- **Two people editing one record.** The last save wins, and the record shows whose it was (decision 27).

## 4. Proof

### Unit tests: backend (pytest)

| File | What it proves | Criterion |
|---|---|---|
| `test_auth.py` | Every route but the health check gives a 401 without a token; the list comes from the app itself. A token is refused when it is expired, unsigned, signed by another key or a shared secret, from another issuer, for another audience, or anonymous. A fault fetching the keys gives a 503. `/api/me` gives the name, initials, email and time zone. | 10 |
| `test_settings.py` | Development and the seed command never use `DATABASE_URL`. A missing or wrong setting is named, and its value is never shown. | 14 |
| `test_people.py` | Adding and changing each of the four kinds of record, by two people. Linked changes: a contact becoming a customer, and links cleared by a delete. Moving a card within a column changes nobody. A request that names a person gets a 422. Sample records say "Sample data", and older ones have no name. | 11 |
| `test_search.py` | Part of a name, in any case, with accented letters, `%` and `_`. Names that start with the text come first. Five of each at most, and `more`. Empty text finds nothing. | 12 |
| `test_migrations.py` | A new file, and one from before this change with its records kept, both match `tables.py`. Running it twice changes nothing. | 14 |
| `test_postgres.py` | The SQL written for Postgres: the 64-bit value, the id counters, the lock and the single renumbering. Encryption is required. No server is needed. | 13 |
| `test_serve.py` | A record's address gets the app. An unknown `/api` address gets a 404 in JSON. A path can't reach files outside the built frontend. Render's host name is accepted, and others are refused. | 13 |
| `test_rules.py` | Names and initials from an email, one-word and odd addresses included. Today on each side of midnight in the team's zone, with the server on UTC. | 10, 13 |
| The existing tests | Pass signed in. Those for startup, reset, the sample data and the tables use `migrate()`. | 2 to 6 |

### Unit tests: frontend (Vitest)

| File | What it proves | Criterion |
|---|---|---|
| `auth.test.ts`, `api.test.ts` | The token goes on every request. A 401 renews it once, then signs out. A 503 doesn't sign out. An answer that arrives after signing out isn't kept. Signing out affects only this browser. | 10 |
| `SignIn.test.tsx`, `App.test.tsx` | Each message on the sign-in screen, and where focus goes. Signed out, every route shows it. | 10 |
| `AddedBy.test.tsx`, `Timeline.test.tsx` | Added by, last changed by only after a change, and "Not recorded". | 11 |
| `SearchAll.test.tsx`, `TopBar.test.tsx` | The groups, "More match", "No matches." and a failed search. Arrow keys, Enter and Escape. A slow answer never replaces a newer one. | 12 |
| `UserMenu.test.tsx`, `theme.test.ts`, `AppShell.test.tsx` | The menu opens, closes and returns focus. Light, Dark and System, a device that changes, an unknown saved value, and storage that fails. | 9 |
| `format.test.ts`, `Deals.test.tsx`, `Pipeline.test.tsx` | Default close dates and the Late marker use the team's day when the computer's is different. | 13 |

### End-to-end tests (Playwright)

| File | Journey | Criterion |
|---|---|---|
| `sign-in.spec.ts` (new) | Signed out, every page shows the sign-in screen. A wrong password. Signing in opens the page asked for. A reload stays signed in. Signing out, then Back, shows no records. | 10 |
| `added-by.spec.ts` (new) | Two people add and change an organization, a contact and a deal. | 11 |
| `search.spec.ts` (new) | Finds and opens one of each by part of a name in the wrong case, by mouse and by keyboard. No match. | 12 |
| `built-app.spec.ts` (new) | The built frontend, served by FastAPI on a test database: sign in, open a record by its address, make a change. | 13 |
| `activities.spec.ts` | Who added an activity, and who changed it. | 11 |
| `theme.spec.ts` | Light, Dark and System from the menu, after a reload, when the device changes, and with no flash. Both modes' colours are unchanged. | 9 |
| `accessibility.spec.ts`, `layout.spec.ts`, `keyboard.spec.ts` | The sign-in screen, the open menu and the open results, in both modes. The pipeline still fits at 1280 px under the top bar. One pass with the keyboard alone, from search to signing out. | 7 to 9 |
| The other existing journeys | Pass signed in. | 1 to 6 |

### The whole change

- `npm run check` passes with the settings file in place, without it, and with false settings in the shell. Any request to another computer fails the end-to-end test that made it, and any connection to one fails the pytest test. That is criterion 14.
- Every unit test takes under a second: `pytest --durations=10`, and Vitest's own times.
- CI passes with no secrets.
- ui-check finds nothing broken or off-brand, in light and dark mode.
- The manual check for the team's app passes, with `npm start` on this computer before the merge and at the onrender.com address after it. That is criterion 13.
