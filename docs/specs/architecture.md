# Architecture

The stack, the repository layout, and how the frontend, the API and the database are built. Part of [the spec](../spec.md), which has the index.

## 4.1 Stack

The stack comes from [TECH_STACK.md](../TECH_STACK.md). Each library below replaces custom code for tables, charts, drag and drop, or dialogs.

| Need | Choice |
|---|---|
| Frontend | React, TypeScript, Vite |
| Routes | React Router |
| Fetching and refresh | TanStack Query |
| Tables | TanStack Table, for display only. The server does the sorting and searching. |
| Charts | Recharts for the line and bar charts. The stacked pipeline bar and the funnel are sized blocks, as in option D. |
| Drag and drop | dnd-kit (core and sortable), with its keyboard sensor |
| Dialogs | The native `<dialog>` element |
| Fonts | The `@fontsource` npm packages for Instrument Sans, Instrument Serif and JetBrains Mono |
| Backend | Python 3.12, FastAPI, Pydantic, SQLAlchemy Core, uvicorn, managed by uv |
| Database | Postgres on Supabase for the team, one SQLite file for development and for each test, both through SQLAlchemy Core. `psycopg` is the Postgres driver. |
| Database migrations | Alembic |
| Sign-in | Supabase Auth, through `@supabase/auth-js` in the browser. PyJWT checks the token in the backend. |
| Hosting | Render, one web service |
| Run both servers | concurrently |
| Frontend tests | Vitest and Testing Library |
| Backend tests | pytest and FastAPI's test client, with `httpx2` (Starlette's test client asks for it and warns about `httpx`) |
| End-to-end tests | Playwright Test with the installed Google Chrome, and @axe-core/playwright |
| Coverage | `@vitest/coverage-v8` for the frontend, `pytest-cov` for the backend |
| Formatting and lint | Prettier and ESLint (the recommended JavaScript, typescript-eslint, React Hooks and jsx-a11y rules) for the frontend; ruff for the backend |
| Type checks | `tsc` for the frontend; ty for the backend |
| Secret scan | gitleaks, installed on the machine, not through npm or uv |

The frontend uses TypeScript 6.0. typescript-eslint does not yet support TypeScript 7, which has no JavaScript API for it to use.

The lock files pin the versions.

Repository layout:

```
package.json              npm scripts; workspace: frontend
pyproject.toml, uv.lock   Python project at the repo root (TECH_STACK.md), with the ruff, ty and coverage settings
.gitleaks.toml           the secret scan: gitleaks' default rules, with the git-ignored .env allowed
AGENTS.md                 instructions for coding agents
lefthook.yml              the git pre-commit hook (4.12)
render.yaml               the web service on Render (4.15)
.env.example              the names of the settings, with no values (4.14)
.github/workflows/ci.yml  CI: the secret scan, then npm run check:quick, on every push (4.12)
.claude/                  Claude Code project settings, the brand skill and the agent hooks (4.12)
frontend/                 React app
  index.html              the page, with the script that sets the saved mode before the app loads (4.9)
  src/
    App.tsx               routes, one table of paths
    main.tsx              entry point: query client and styles
    api.ts                calls to /api, with the sign-in token, and query keys
    auth.ts               signing in and out, and the session (4.9)
    format.ts             money, dates and timeline labels (R24)
    board.ts              pipeline moves and totals (4.9)
    theme.ts              the light, dark or system choice, kept in the browser (R25)
    styles/               colour tokens for both modes, fonts and global styles
    ui/                   shared pieces: app shell, top bar, search, user menu, table, dialog, pills, timeline, activity form, form field
    pages/                one file per section: list, detail view and record form; and the sign-in and not-found pages
    test/                 shared test setup and render helper
  vite.config.ts          dev server; forwards /api and /config.json to the backend; the Vitest coverage thresholds
  eslint.config.js        the lint rules, including complexity 15 per function
  .prettierrc.json        the formatting settings
backend/
  app/
    main.py               FastAPI app, startup, the health check, /config.json, mounts the CRM routes
    serve.py              the built app: Postgres, and the frontend's built files (4.10)
    settings.py           reads and checks the settings (4.14)
    auth.py               checks the sign-in token (4.10)
    db.py                 the SQLite and Postgres engines, running the migrations, write_transaction
    migrations/           the changes to the tables, in order (4.3)
    crm/                  the sales CRM. Later areas sit beside it.
      tables.py           the seven tables (4.3)
      rules.py            pure rules (4.4)
      schemas.py          request and response models (4.6)
      people.py           people, and the names shown on records
      search.py           the search in the top bar
      records.py          organizations, contacts and deals: reads, writes, delete clean-up, deal stage rules
      activities.py       activities, timelines and stage change entries
      pipeline.py         board, moves, adding a deal to a column
      dashboard.py        dashboard figures
      routes.py           every CRM endpoint (4.5), thin; the sign-in and get_today dependencies
      seed.py             sample data and reset, as a command
  tests/                  pytest, grouped by area (4.13)
e2e/
  playwright.config.ts
  fixtures.ts             shared fixtures: signing in, and the console-error and localhost-only guards
  dev-check.mjs           the app on a scratch database, with invented people, for ui-check (npm run dev:check)
  tests/                  end-to-end tests (4.13)
data/                     accountable.db, the local data, created at first start (not in git)
docs/
  spec.md                 the product as it is today: a summary, with an index of specs/
  specs/                  the detail of the spec, one file per product area
  TECH_STACK.md           the stack
  STATUS.md               how to run the app, and what's done so far
  STANDARDS.md            how code is written in this repo
  REVIEW.md               the review policy
  IMPROVE.md              improving the harness, at Deploy before the merge
  changes/<branch name>/  each change's intent.md and plan.md, such as changes/mvp/ for the first build
  mockups/                the four design mockups (decision 19)
```

`data/`, `e2e/.tmp/`, `frontend/dist/` and `.env` are in `.gitignore`.

## 4.2 Architecture

The team's app, on Render:

```
Browser (Google Chrome)
  React app, served by FastAPI
      | signs in with Supabase Auth, straight from the browser, and gets a token
      | JSON over HTTPS at /api, with the token
  FastAPI on Render
      | checks the token against Supabase's public keys
      | routes, then domain modules, then SQLAlchemy Core
  Postgres on Supabase
```

Development, on this computer:

```
Browser (Google Chrome)
  React app, served by Vite at http://localhost:5173
      | signs in with Supabase Auth, as above
      | JSON over HTTP at /api, with the token (Vite forwards /api to the backend)
  FastAPI at http://127.0.0.1:8000
      | checks the token, then as above
  SQLite file at data/accountable.db
```

- On this computer, the backend listens on 127.0.0.1 only, in both ways of running. Nothing else on the network can reach it. It also refuses any request whose Host is not `localhost` or `127.0.0.1`, so a web page that points its own domain at this computer (DNS rebinding) gets a 400. On Render it also accepts the app's own onrender.com name.
- Each request that writes runs in one transaction. A pipeline move, a deal save that changes the stage, or a delete that clears links either finishes completely or changes nothing. Write requests take turns (`db.write_transaction`), so one request's reads never see another's half-done work, such as two moves at once leaving a gap in a column. On Postgres they take turns across every running copy of the app, because Render runs the old and new versions together during a deploy.
- The connection to Postgres is always encrypted.
- The rules in 4.4 are pure functions in `crm/rules.py`. The domain modules call them, and the tests call them directly.

## 4.3 Data model

Money is stored as whole cents. Timestamps are stored in UTC. Close dates and follow-up dates are calendar dates in the team's time zone (R30).

Each table is in its area's file: [organizations.md](organizations.md), [contacts.md](contacts.md), [deals.md](deals.md), [activities.md](activities.md) (activities and stage_changes), [sign-in.md](sign-in.md) (people, and the `created_by` and `updated_by` columns) and [running.md](running.md) (app_state).

Notes:

- The links are declared as foreign keys in the table definitions. The clean-up on delete is done by the domain modules in code (R8), not by database cascade rules. All SQL then goes through SQLAlchemy Core, and the code needs no raw SQL.
- Indexes: deals (stage, position), deals (close_date), activities (contact_id), activities (deal_id), activities (follow_up_date), stage_changes (deal_id), and the links contacts (organization_id), deals (organization_id) and deals (contact_id).
- Supabase Auth keeps the accounts and passwords. The people table holds only an id, an email and a name.
- `created_by` and `updated_by` are plain columns, not foreign keys.
- The tables change through Alembic's migrations, in `backend/app/migrations/`, which use its operations and no raw SQL. The first one makes the tables as they were before sign-in, the second adds people, and the third stops SQLite using an id again. A local file from before the migrations keeps its records: it is marked as having the first, then gets the rest. A test checks that the migrations and `tables.py` agree.
- An id is never used again after its record is deleted, so an old link or a form left open in another tab gets "not found", not a newer record. Postgres works this way by itself. Resetting to the sample data is the exception: it puts the sample records back under their own ids.
- A database belongs to this version of Accountable. The course's own branches, such as `week1day5-end`, number their migrations the same way but make different tables, so never point one version at the other's database, local or on Supabase.
- The tables are the same on SQLite and Postgres. `value_cents` is a 64-bit integer, as the largest deal value doesn't fit in Postgres's usual one. On Postgres, loading the sample data also moves each table's id counter past the ids it used.

## 4.4 Rules

All rules are pure functions in `crm/rules.py`, with their own tests:

- [deals.md](deals.md): probability, expected revenue, open and late deals.
- [activities.md](activities.md): follow-up windows and timeline order.
- [dashboard.md](dashboard.md): the 12-month window and the funnel.
- [sign-in.md](sign-in.md): names and initials.
- [running.md](running.md): today in the team's time zone.

## 4.5 API

The base path is `/api`. Requests and responses are JSON. Amounts are in cents. Dates are `YYYY-MM-DD`. Timestamps are ISO 8601 with a `Z` suffix (UTC).

Every endpoint needs a sign-in (R26), except the health check. Each area's file lists its own endpoints. This one belongs to no area:

| Method and path | Purpose |
|---|---|
| GET /api/health | Returns `ok`. Used to check the server is up. Needs no sign-in. |

Errors:

- 401 without a valid sign-in, and 503 when the sign-in can't be checked ([sign-in.md](sign-in.md)).
- 404 when a record does not exist. The body is `{ "detail": "..." }`.
- 422 when a value is invalid. The body lists each problem with its field name, so the form can show it beside the field. An id too large to exist also gets a 422 that names the field.

## 4.9 Frontend structure

Routes:

| Path | Page |
|---|---|
| `/` | Redirects to `/dashboard` |
| `/dashboard` | Dashboard |
| `/organizations`, `/organizations/:id` | List and detail |
| `/contacts`, `/contacts/:id` | List and detail |
| `/deals`, `/deals/:id` | List and detail |
| `/pipeline` | Board |
| any of these, signed out | Sign-in, at the same address |
| anything else | Page not found |

Data handling:

- Each read is a TanStack Query call to `/api`. The search, filter and sort settings are part of the query key and the address, so each table keeps its own state.
- After a write, the app refreshes every query that the write could change: lists, detail pages, the pipeline, the dashboard and the timelines. With at most 1,000 contacts, a full refresh is fast enough.
- There is no React `<StrictMode>`: in development mode it renders everything twice.
- `todayIso` in `format.ts` gives the browser today's date in the team's time zone, which `/api/me` supplies. Until it answers, the deal form leaves the default close date blank, and the Pipeline shows "Loading…", so neither can show a wrong day. If the form is saved while the date is still blank, the server sets it.

Shared pieces live in `ui/`: AppShell, with the sidebar and the top bar, which holds the search and the user menu; AddedBy, the line on the detail pages (R27); Email, which breaks a long address after the @; Table (TanStack Table, with sortable headings and the Add button), SearchBox and FilterTabs; Dialog (wraps `<dialog>`) and ConfirmDialog; StagePill, StatusPill and LatePill; Timeline; ActivityForm, which the contact and deal pages both use; and Field, the labelled field with its error and the checks in 4.6, and useSave, the steps of saving, which all four record forms use. Each page file in `pages/` holds its list, its detail view and its own record form. The pipeline page holds its board, its columns and its cards. Panels and stat tiles are CSS classes. The line and bar charts use Recharts directly; the stacked pipeline bar and the funnel are sized blocks.

## 4.10 Backend structure

- `crm/routes.py` is thin. It reads the request, calls a function in `records.py`, `activities.py`, `pipeline.py`, `dashboard.py` or `search.py`, and returns the response. It passes the signed-in person to each function that writes.
- The domain modules hold the reads and writes, using SQLAlchemy Core. Each write is one transaction, inside `db.write_transaction`, so writes take turns: through a lock in the process on SQLite, and also through a Postgres advisory lock on the team's database. SQLite's BEGIN IMMEDIATE would do the same across processes, but it needs raw SQL (decision 14).
- In the built app, `serve.py` serves the frontend's files. An address outside `/api` that isn't a file gets `index.html` when the browser opens it as a page, so a link to a record opens it. A missing script or image gets a 404. An unknown address under `/api`, or a known one with the wrong method, gets a 404 in JSON. The browser checks for a new `index.html` on every visit, and keeps the other files, whose names change with their contents.
- FastAPI's own documentation pages are turned off, as they need no sign-in.
- Routes get today's date in the team's time zone from a FastAPI dependency, `get_today`. Tests replace it with a fixed date through `app.dependency_overrides`. The domain functions take the date as an argument.

## 5. Design decisions

14\. **No database cascades.** Clean-up on delete happens in the domain modules (4.10). The code needs no SQL text.

20\. **Package layout.** The backend has one package for the CRM, `backend/app/crm/`, so a later area such as ERP can sit beside it. The backend has two layers: thin routes, and domain modules that hold the reads and writes. There is no repository layer, no generic CRUD base and no dependency container. The frontend keeps shared pieces in `ui/` and each section's page, forms and detail views in `pages/`. A shared helper is extracted only when a third case needs it, as `ui/Field.tsx` is for the four forms.

31\. **SQLite for development and tests, Postgres for the team.** Development needs no second database, tests stay quick and need no connection, and nobody's trial records reach the team. The cost is that the automated tests don't run on Postgres. The code keeps to what both do the same, tests check the SQL written for Postgres, and the manual check (section 7) covers the rest. Names may sort slightly differently on the two.
