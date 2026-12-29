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
| Database | One SQLite file, accessed through SQLAlchemy Core |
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
.github/workflows/ci.yml  CI: the secret scan, then npm run check:quick, on every push (4.12)
.claude/                  Claude Code project settings, the brand skill and the agent hooks (4.12)
frontend/                 React app
  index.html              the page, with the script that sets the saved mode before the app loads (4.9)
  src/
    App.tsx               routes, one table of paths
    main.tsx              entry point: query client and styles
    api.ts                calls to /api and query keys
    format.ts             money, dates and timeline labels (R24)
    board.ts              pipeline moves and totals (4.9)
    theme.ts              the light or dark choice, kept in the browser (R25)
    styles/               colour tokens for both modes, fonts and global styles
    ui/                   shared pieces: app shell, table, dialog, pills, timeline, activity form, form field
    pages/                one file per section: list, detail view and record form; and the not-found page
    test/                 shared test setup and render helper
  vite.config.ts          dev server; forwards /api to the backend; the Vitest coverage thresholds
  eslint.config.js        the lint rules, including complexity 15 per function
  .prettierrc.json        the formatting settings
backend/
  app/
    main.py               FastAPI app, startup, the health check, mounts the CRM routes
    db.py                 database path from an environment variable, engine, table creation, write_transaction
    crm/                  the sales CRM. Later areas sit beside it.
      tables.py           the six CRM tables (4.3)
      rules.py            pure rules (4.4)
      schemas.py          request and response models (4.6)
      records.py          organizations, contacts and deals: reads, writes, delete clean-up, deal stage rules
      activities.py       activities, timelines and stage change entries
      pipeline.py         board, moves, adding a deal to a column
      dashboard.py        dashboard figures
      routes.py           every CRM endpoint (4.5), thin; the get_today dependency
      seed.py             sample data and reset, as a command
  tests/                  pytest, grouped by area (4.13)
e2e/
  playwright.config.ts
  fixtures.ts             shared fixtures: the console-error and localhost-only guards
  tests/                  end-to-end tests (4.13)
data/                     accountable.db, created at first start (not in git)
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

`data/` and `e2e/.tmp/` are in `.gitignore`.

## 4.2 Architecture

```
Browser (Google Chrome)
  React app, served by Vite at http://localhost:5173
      | JSON over HTTP at /api (Vite forwards /api to the backend)
  FastAPI at http://127.0.0.1:8000
      | routes, then domain modules, then SQLAlchemy Core
  SQLite file at data/accountable.db
```

- The backend listens on 127.0.0.1 only. Nothing else on the network can reach it. It also refuses any request whose Host is not `localhost` or `127.0.0.1`, so a web page that points its own domain at this computer (DNS rebinding) gets a 400.
- Each request that writes runs in one transaction. A pipeline move, a deal save that changes the stage, or a delete that clears links either finishes completely or changes nothing. Write requests take turns (`db.write_transaction`), so one request's reads never see another's half-done work, such as two moves at once leaving a gap in a column. The app runs as one process.
- The rules in 4.4 are pure functions in `crm/rules.py`. The domain modules call them, and the tests call them directly.

## 4.3 Data model

Money is stored as whole cents. Timestamps are stored in UTC. Close dates and follow-up dates are calendar dates in the computer's local time.

Each table is in its area's file: [organizations.md](organizations.md), [contacts.md](contacts.md), [deals.md](deals.md), [activities.md](activities.md) (activities and stage_changes) and [running.md](running.md) (app_state).

Notes:

- The links are declared as foreign keys in the table definitions. The clean-up on delete is done by the domain modules in code (R8), not by database cascade rules. All SQL then goes through SQLAlchemy Core, and the code needs no raw SQL.
- Indexes: deals (stage, position), deals (close_date), activities (contact_id), activities (deal_id), activities (follow_up_date), stage_changes (deal_id), and the links contacts (organization_id), deals (organization_id) and deals (contact_id).
- There is no users table, because there is no sign-in yet.

## 4.4 Rules

All rules are pure functions in `crm/rules.py`, with their own tests:

- [deals.md](deals.md): probability, expected revenue, open and late deals.
- [activities.md](activities.md): follow-up windows and timeline order.
- [dashboard.md](dashboard.md): the 12-month window and the funnel.

## 4.5 API

The base path is `/api`. Requests and responses are JSON. Amounts are in cents. Dates are `YYYY-MM-DD`. Timestamps are ISO 8601 with a `Z` suffix (UTC).

Each area's file lists its own endpoints. This one belongs to no area:

| Method and path | Purpose |
|---|---|
| GET /api/health | Returns `ok`. Used to check the server is up. |

Errors:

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
| anything else | Page not found |

Data handling:

- Each read is a TanStack Query call to `/api`. The search, filter and sort settings are part of the query key and the address, so each table keeps its own state.
- After a write, the app refreshes every query that the write could change: lists, detail pages, the pipeline, the dashboard and the timelines. With at most 1,000 contacts, a full refresh is fast enough.
- There is no React `<StrictMode>`: the app is served in development mode (decision 13), where StrictMode renders everything twice.

Shared pieces live in `ui/`: AppShell, with the Dark mode switch; Table (TanStack Table, with sortable headings and the Add button), SearchBox and FilterTabs; Dialog (wraps `<dialog>`) and ConfirmDialog; StagePill, StatusPill and LatePill; Timeline; ActivityForm, which the contact and deal pages both use; and Field, the labelled field with its error and the checks in 4.6, which all four forms use. Each page file in `pages/` holds its list, its detail view and its own record form. The pipeline page holds its board, its columns and its cards. Panels and stat tiles are CSS classes. The line and bar charts use Recharts directly; the stacked pipeline bar and the funnel are sized blocks.

## 4.10 Backend structure

- `crm/routes.py` is thin. It reads the request, calls a function in `records.py`, `activities.py`, `pipeline.py` or `dashboard.py`, and returns the response.
- The domain modules hold the reads and writes, using SQLAlchemy Core. Each write is one transaction, inside `db.write_transaction`, so writes take turns in the one process. SQLite's BEGIN IMMEDIATE would do the same across processes, but it needs raw SQL (decision 14).
- Routes get today's date from a FastAPI dependency, `get_today`. Tests replace it with a fixed date through `app.dependency_overrides`. The domain functions take the date as an argument.

## 5. Design decisions

14\. **No database cascades.** Clean-up on delete happens in the domain modules (4.10). The code needs no SQL text.

20\. **Package layout.** The backend has one package for the CRM, `backend/app/crm/`, so a later area such as ERP can sit beside it. The backend has two layers: thin routes, and domain modules that hold the reads and writes. There is no repository layer, no generic CRUD base and no dependency container. The frontend keeps shared pieces in `ui/` and each section's page, forms and detail views in `pages/`. A shared helper is extracted only when a third case needs it, as `ui/Field.tsx` is for the four forms.
