# Spec: Accountable

This file describes Accountable as it is today: the problem it solves, what it does and how it is built. It is the authority on the product. A change updates this file on its own branch, so that once the change is merged, this file describes the product with that change in it.

Each change also has a folder, `docs/changes/<branch name>/`, with its `intent.md` and `plan.md`. Those are the record of that change. Where they differ from this file, this file is right.

The stack is in [TECH_STACK.md](TECH_STACK.md), and the look follows the brand skill in `.claude/skills/brand/SKILL.md`.

How to read this document:

- Section 1 says what Accountable is, and section 2 who uses it.
- Section 3 lists what Accountable does, as numbered requirements (R1 to R25).
- Section 4 is the design: the stack, the data, the rules, the API, the screens, the look, the sample data and the tests.
- Section 5 lists the design decisions and the reason for each.
- Section 6 gives the acceptance criteria, with the requirements and tests that cover each one.
- Section 7 is the manual check for criterion 8.

Requirement, section and decision numbers are referred to in the code, such as "R8" or "spec 4.7". Keep them stable: add new ones at the end of their list.

## Problem

A small business keeps track of its customers and sales in spreadsheets, inboxes and people's heads. Nobody can see at a glance which companies we deal with, who our contacts are, what's in the sales pipeline, what happened last with a customer or what needs doing next.

## 1. What Accountable is

Accountable is a business management system: a sales CRM that will grow into a full Business OS, including ERP. Today it is a complete sales CRM for one person, running on their own computer: a private Salesforce that does the everyday CRM essentials really well. It should feel sharp, modern and professional, and be a pleasure to use.

It has five sections (Dashboard, Organizations, Contacts, Deals and Pipeline), four kinds of record (organization, contact, deal and activity), sample data and a dashboard. It runs in Google Chrome with no internet connection. Anything under "Not in Accountable yet" in section 3 is out of scope.

## 2. Who uses it

One salesperson, every working day, on a laptop or desktop screen at least 1280 px wide. The person who starts the app may not be a developer. Other sales team members join later. No other systems are involved yet.

## 3. Requirements

### Running and starting

**R1. One command starts the app.** `npm run dev` starts the backend and the frontend. It works the same on Mac, Linux and Windows. The first-time setup steps are in [STATUS.md](STATUS.md). The app opens at `http://localhost:5173` and lands on the Dashboard.

**R2. Navigation.** The sidebar lists the five sections in this order: Dashboard, Organizations, Contacts, Deals, Pipeline. The current section is marked. Each page has one main heading. `/` opens the Dashboard. An unknown address shows a short "Page not found" message with a link to the Dashboard.

**R3. Sample data on first start.** When the database is new, the app loads the sample data (4.11). Every section then has records to look at.

### The records

**R4. Organizations.** Fields: name (required), website, industry and notes. The table shows name, industry, website, number of contacts and number of deals. The detail page shows every field, the organization's contacts and its deals. Each contact and deal links to its own page.

**R5. Contacts.** Fields: name (required), email, phone, job title, organization and status (lead, qualified or customer). A lead is a contact with the lead status, so there is no separate list of leads. A new contact starts as a lead. The table shows name, organization, job title, email, phone and status. A filter above the table shows All, Lead, Qualified or Customer. The detail page shows every field, the linked organization, the contact's deals and the timeline (R11).

**R6. Deals.** Fields: name (required), organization (optional), main contact (optional), stage (required), value in US dollars (required), probability of close (0% to 100%, see R13) and close date (required). The table shows name, organization, main contact, stage, value, probability, expected revenue and close date. A filter above the table shows all deals or one stage. The default sort is by close date, soonest first. The detail page shows every field, the linked organization and main contact, the timeline (R11) and a Log activity button.

A deal is **late** when its stage is open (New, Qualified, Proposal or Negotiation) and its close date is before today. A late deal shows a Late marker with the number of days late. The marker appears in the table, on the detail page and on the pipeline card (R16).

### Tables

**R7. Every table has the same tools.** Organizations, Contacts and Deals each have:

- A search box. It matches the record's name. Contacts also match on email. Contacts and deals also match on the organization's name.
- Sortable column headings. Click a heading to sort by it; click again to reverse the order. The heading tells screen readers the current direction (`aria-sort`).
- An Add button above the table: Add organization, Add contact or Add deal.
- Edit and Delete on each row. Each button names its record, for example "Edit Northgate Logistics".
- A name in the table that links to the record's detail page.

Forms open in a dialog. The Organizations and Contacts tables sort by name by default.

### Deleting

**R8. Deleting asks first.** Delete always opens a confirmation dialog. The Cancel button has focus when the dialog opens. Nothing is deleted until the person chooses Delete. The dialog says what happens to linked records:

| Record | What happens to linked records |
|---|---|
| Organization | Its contacts and deals stay. They no longer link to an organization. |
| Contact | Its activities are deleted. Its deals stay and no longer link to a main contact. |
| Deal | Its activities and its stage changes are deleted. |
| Activity | Only the activity is deleted. |

The dialog gives the counts, for example "Its 4 contacts and 3 deals stay." The `delete-impact` endpoint supplies the counts (4.5). After a delete, focus goes to the start of the page's content. A delete from a record's own detail page goes back to the list.

### Activities and follow-ups

**R9. Activities.** From any contact page or deal page, the person can log an activity. An activity has:

- a type: note, call or email
- a description (required)
- when it happened: a date and time, set to now by default, and never later than now
- a follow-up date (optional)
- a done checkbox, shown once a follow-up date is set

An activity can be edited and deleted. It belongs to one contact or to one deal, never to both.

**R10. Follow-ups on the Dashboard.** A follow-up is an activity that has a follow-up date and is not done. The Dashboard lists:

- overdue follow-ups: the date is before today
- follow-ups coming up: the date is from today to seven days from today, inclusive

Each follow-up has a Mark done checkbox. Marking it done removes it from the Dashboard at once. The activity stays in the timeline. Follow-ups due more than seven days ahead are not on the Dashboard. If marking done does not save, the box unticks and a message says so. The Done checkbox in a timeline also says so when the save fails.

### Timelines and stage changes

**R11. Timelines.** A timeline is a list of entries, newest first. Each entry shows its date and time, a short label and the record it relates to.

- The contact timeline shows the contact's activities and the stage changes on the contact's deals.
- The deal timeline shows the deal's activities and its stage changes.
- The Dashboard's recent activity shows the 10 newest activities and stage changes across all records.

**R12. Stage changes are recorded by the app.** Whenever a deal's stage changes, by drag or by the edit form, the app adds an entry such as "Moved from Proposal to Negotiation". The person does nothing extra.

- No entry is made when a deal is created, or when a card moves to another place in the same column.
- Stage change entries cannot be edited. They are removed when their deal is deleted.

### Probability and the Won stage

**R13. Probability of close.** Each stage has a usual probability:

| Stage | Usual probability |
|---|---|
| New | 10% |
| Qualified | 25% |
| Proposal | 50% |
| Negotiation | 75% |
| Won | 100% |
| Lost | 0% |

- A new deal takes the probability typed in the form. If none is typed, it takes its stage's usual probability.
- When the stage changes, the deal takes the new stage's usual probability. If the same save also sets a probability, the typed value is kept.
- A probability set by hand stays until the stage changes.
- Expected revenue for a deal is its value times its probability, rounded to the cent.

**R14. Won deals and close dates.**

- When a deal moves to Won, its main contact becomes a customer if the contact is a lead or qualified. A customer stays a customer. This applies to a drag and to the edit form.
- When a deal moves to Won or Lost, its close date becomes today, unless the same save sets a close date.
- A deal added straight into Won or Lost follows the same rules: its close date is today unless the save sets one, and at Won its main contact becomes a customer. When a won deal gets a new main contact, that contact becomes a customer too.
- A deal counts as won in the month of its close date.

### Pipeline board

**R15. Board layout and moving cards.** The Pipeline shows six columns, one per stage, in this order: New, Qualified, Proposal, Negotiation, Won, Lost. The six columns fit on one screen at 1280 px wide, with no sideways scrolling.

- Drag a card to another column to change the deal's stage. The card takes that stage's usual probability (R13).
- Drag a card within its column to change its place. Its probability does not change.
- A card can be dropped anywhere in a column: above, between or below the other cards. It stays where it was dropped, including after a refresh.
- A keyboard user can do the same. Space picks up a card. The arrow keys move it between columns and places. Space drops it. Escape cancels. After each move, the screen reader says where the card is now.
- If the server refuses a move, the card goes back to where it was and a message says the move did not save.

**R16. Adding deals, totals and late cards.**

- Each column has an Add deal button. A deal added there starts in that column's stage, at the bottom of the column.
- Each column header shows the number of deals, their total value and their expected revenue.
- The board header shows the same figures for the open deals only (New to Negotiation).
- The totals and expected revenue change as soon as a card moves.
- Late deals show the Late marker on their cards (R6).

**R17. Dashboard.** The Dashboard shows:

- Four figures in one panel: revenue won in the last 12 months, deals won in the last 12 months, open pipeline (value and count of open deals), and expected revenue from open deals.
- A line chart of revenue won for each of the last 12 months, including the current month. A month with no wins shows zero.
- A bar chart of deals won for each of the same 12 months.
- A pipeline visual: the value of open deals by stage (New to Negotiation) as one stacked bar, with the value and count for each stage.
- A sales funnel. Each stage counts the deals now at that stage or further on. New counts all deals at New, Qualified, Proposal, Negotiation or Won. Qualified counts all deals at Qualified or further on. The rest follow the same pattern, and Won counts the deals at Won. Lost deals are not counted. A note under the funnel says so.
- The follow-ups panel (R10).
- The recent activity list (R11).

The backend works out every figure from the data, so the figures always match the records.

### Saving and reset

**R18. Changes are kept.** Each change is saved as soon as the person saves it. Changes are still there after a browser refresh and after the app restarts. Sample data loads only when the database is new. Deleting records does not bring the sample data back.

**R19. Reset.** `npm run seed` replaces all data with the sample data. It asks the person to confirm first. `npm run seed -- --yes` skips the question.

### Look and feel

**R20. Brand and layout.** The app follows the brand skill for fonts, colours, surfaces and tone. Where brand guidance and general design advice differ, the brand wins. Light mode is the default, and dark mode is a choice (R25). The layout works at 1280 px wide and wider. The Dashboard is visually strong: the figures, the two charts, the pipeline visual and the funnel.

**R21. Keyboard and labels.** Every action works from the keyboard. That covers sorting, searching, filtering, adding, editing, deleting, logging an activity, marking a follow-up done and moving a card (R15).

- Every control has a label that a screen reader reads. An icon-only button names its record.
- Focus is visible on every control.
- Dialogs trap focus, close with Escape and return focus to the control that opened them.
- Form errors appear next to the field and are announced.
- Colour is never the only signal. Each stage has a name. A late deal has the word Late. A status has a word.

**R22. Speed and capacity.** Each screen shows its main content within one second on a laptop with the sample data. The app handles up to 500 deals and 1,000 contacts at the same speed.

**R23. Platform, offline and currency.** The app runs in Google Chrome on Mac, Linux and Windows. Other browsers are not supported. It needs no internet connection. The fonts ship with the app, and the app makes no request to any other host. All money is in US dollars.

**R24. Formats.** Amounts show a dollar sign and thousands separators, for example $12,500. Column headings and chart titles that show amounts also say USD. Dates show as 23 Nov 2026. Times show in the computer's local time zone.

**R25. Dark mode.** A switch labelled "Dark mode" sits at the foot of the sidebar, so it is on every page. It turns dark mode on and off at once, with no reload.

- Light mode is the default. Light mode looks exactly as it did before dark mode was added, apart from the switch.
- The choice is kept in this browser and survives a reload and a restart of the app. Another browser, or a browser whose saved choice is cleared, starts in light mode.
- Dark mode covers every section, every page and every part of a page: the sidebar, tables, pills, the pipeline board, the charts, dialogs, forms and messages.
- Text in dark mode meets the same contrast rules as light mode (4.8). Focus stays visible.
- The page opens in the saved mode straight away, with no flash of the other mode.

### Not in Accountable yet

- Sign-in, user accounts, several people sharing the same data, or a record of who did what
- Reaching Accountable from anywhere but the computer it runs on
- A layout for phones
- Following the computer's own dark mode setting
- AI features
- Email, calendar or phone integrations
- Currencies other than US dollars
- Reports beyond the Dashboard
- Tags or custom fields
- Changing the pipeline stages
- Importing or exporting data

## 4. Design

### 4.1 Stack

The stack comes from [TECH_STACK.md](TECH_STACK.md). Each library below replaces custom code for tables, charts, drag and drop, or dialogs.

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
.github/workflows/ci.yml  CI: the secret scan, then npm run check, on every push (4.12)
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
  spec.md                 this file: the product as it is today
  TECH_STACK.md           the stack
  STATUS.md               how to run the app, and what's done so far
  STANDARDS.md            how code is written in this repo
  REVIEW.md               the review policy
  IMPROVE.md              improving the harness, at Deploy before the merge
  changes/<branch name>/  each change's intent.md and plan.md, such as changes/mvp/ for the first build
  mockups/                the four design mockups (decision 19)
```

`data/` and `e2e/.tmp/` are in `.gitignore`.

### 4.2 Architecture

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

### 4.3 Data model

Money is stored as whole cents. Timestamps are stored in UTC. Close dates and follow-up dates are calendar dates in the computer's local time.

**organizations**: id, name, website, industry, notes, created_at, updated_at

**contacts**: id, name, email, phone, job_title, organization_id (optional link to organizations), status (lead, qualified or customer), created_at, updated_at

**deals**: id, name, organization_id (optional), contact_id (optional), stage (new, qualified, proposal, negotiation, won or lost), value_cents (zero or more), probability (whole number from 0 to 100), close_date, position (place in the stage's column, from 0), created_at, updated_at

**activities**: id, type (note, call or email), contact_id (optional), deal_id (optional), description, occurred_at, follow_up_date (optional), is_done, created_at, updated_at. Exactly one of contact_id and deal_id is set. A CHECK constraint enforces this.

**stage_changes**: id, deal_id, from_stage, to_stage, changed_at

**app_state**: key, value. Holds the flag that records that the sample data has loaded.

Notes:

- The links are declared as foreign keys in the table definitions. The clean-up on delete is done by the domain modules in code (R8), not by database cascade rules. All SQL then goes through SQLAlchemy Core, and the code needs no raw SQL.
- Indexes: deals (stage, position), deals (close_date), activities (contact_id), activities (deal_id), activities (follow_up_date), stage_changes (deal_id), and the links contacts (organization_id), deals (organization_id) and deals (contact_id).
- There is no users table, because there is no sign-in yet.

### 4.4 Rules

All rules are pure functions in `crm/rules.py`, with their own tests:

- `usual_probability(stage)`: the values in R13.
- `expected_revenue_cents(value_cents, probability)`: value times probability, rounded half up to the cent.
- `is_open(stage)`: true for New, Qualified, Proposal and Negotiation.
- `is_late(stage, close_date, today)`: true when the deal is open and the close date is before today. Days late is today minus the close date.
- `probability_after_stage_change(requested, new_stage)`: returns the requested probability if one is sent with the change, otherwise the usual probability for `new_stage`. (The stored probability is not an input: a stage change always replaces it.)
- `follow_up_bucket(due, today)`: returns overdue, coming_up or later (R10).
- `last_twelve_months(today)`: the 12 calendar months, oldest first, ending with the current month (R17).
- `funnel_counts(stage_counts)`: the cumulative counts in R17.
- `timeline_order(entries, key)`: newest first. Ties are broken by kind (activities before stage changes), then by id. `key` reads the time, kind and id from an entry, so contact and deal timelines can share it.

### 4.5 API

The base path is `/api`. Requests and responses are JSON. Amounts are in cents. Dates are `YYYY-MM-DD`. Timestamps are ISO 8601 with a `Z` suffix (UTC).

| Method and path | Purpose |
|---|---|
| GET /api/health | Returns `ok`. Used to check the server is up. |
| GET /api/organizations | List. Query: `q`, `sort` (name, industry, website, contacts or deals), `order` (asc or desc). |
| POST /api/organizations | Create. |
| GET /api/organizations/{id} | One organization, with its contacts and deals. |
| PATCH /api/organizations/{id} | Change some fields. |
| DELETE /api/organizations/{id} | Delete, and clear the links (R8). |
| GET /api/organizations/{id}/delete-impact | Counts of the contacts and deals that stay. |
| GET /api/contacts | List. Query: `q`, `status` (all, lead, qualified or customer), `sort`, `order`. |
| POST, GET, PATCH, DELETE /api/contacts/{id} | As for organizations. GET includes the organization and the deals. |
| GET /api/contacts/{id}/delete-impact | Counts of the activities that are deleted and the deals that stay. |
| GET /api/contacts/{id}/timeline | Timeline entries (R11). |
| GET /api/deals | List. Query: `q`, `stage` (all, or one stage), `sort` (name, organization, contact, stage, value, probability, expected_revenue or close_date), `order`. |
| POST, GET, PATCH, DELETE /api/deals/{id} | As for organizations. GET includes the organization and the main contact. PATCH applies R12 to R14. |
| GET /api/deals/{id}/delete-impact | Counts of the activities and stage changes that are deleted. |
| GET /api/deals/{id}/timeline | Timeline entries (R11). |
| POST /api/activities | Log an activity. The body names either a contact or a deal. |
| PATCH /api/activities/{id} | Edit an activity, or mark it done. |
| DELETE /api/activities/{id} | Delete an activity. |
| GET /api/pipeline | The board: six columns in order, each with its deals in order, and the totals (R16). |
| POST /api/pipeline/move | Body: `deal_id`, `stage`, `position` (0 is the top of the column). Moves the card and returns the whole board. |
| GET /api/dashboard | Every dashboard figure (R17), in one response. |

Errors:

- 404 when a record does not exist. The body is `{ "detail": "..." }`.
- 422 when a value is invalid. The body lists each problem with its field name, so the form can show it beside the field. An id too large to exist also gets a 422 that names the field.

### 4.6 Validation

| Field | Rule |
|---|---|
| Names of organizations, contacts and deals | Required. From 1 to 200 characters after spaces are trimmed. |
| Website, industry, job title | Optional. Up to 200 characters. |
| Email | Optional. Up to 200 characters. Needs text, one @ and more text. |
| Phone | Optional. Up to 40 characters. |
| Notes | Optional. Up to 5,000 characters. |
| Activity description | Required. Up to 2,000 characters. |
| Value | Required. From $0 to $100,000,000, with at most two decimal places. |
| Probability | Whole number from 0 to 100. |
| Close date, follow-up date | A real calendar date. |
| Activity date and time | A real date and time ("Enter a real date and time."), not later than now. |
| Stage, status, activity type | One of the listed values only. |

The server makes the final check. The forms apply the same rules first, so the person sees the message before anything is sent. If the server rejects a field the form does not have, such as a contact deleted in the meantime, the form shows that error as its own message.

### 4.7 Screens

Every page has the same frame. A sidebar panel holds the Accountable wordmark (Instrument Serif) and the five links, with the Dark mode switch at its foot (R25). The main area sits on the page background. Each page has its heading, then its tools (search, filter, Add button), then its content.

**Dashboard**

- Heading "Dashboard", with the accent line "How sales are going" in Instrument Serif.
- Row 1: one panel with four figures side by side. Each has a small colour dot, a label, a large figure in JetBrains Mono and a line of context, such as "Last 12 months" or "22 open deals". The large figures shrink from 40 px on narrower screens, so seven-figure amounts fit at 1280 px.
- Row 2: the revenue line chart, full width.
- Row 3: the pipeline visual, full width. One stacked bar in stage order, with a tile under it for each stage that gives its name, value and count.
- Row 4: the deals-won bar chart (7 of 12 columns) and the funnel (5 of 12).
- Row 5: the follow-ups panel and the recent activity list, half width each.

**Organizations**: search, Add organization and the table (R7). The detail page has the name as heading, the fields, Edit and Delete, and two lists: Contacts and Deals. Each row links to its page.

**Contacts**: search, the status filter, Add contact and the table. The detail page has the name as heading, Edit and Delete, the fields with a link to the organization, the Deals list, and the Timeline with a Log activity button above it.

**Deals**: search, the stage filter, Add deal and the table. The detail page has the name as heading, a stage label, the Late marker if late, the fields with links to the organization and the main contact, the Timeline with a Log activity button, and Edit and Delete.

**Pipeline**: heading "Pipeline", then a panel with the open totals (open deals, open value and expected revenue). Six lanes, one per stage, sit on the page background. Each lane header is a pill in the stage colour with the stage name and the deal count. Under it are the lane's value and expected revenue, then an Add deal button, then the cards. A card is a panel and shows the deal name (a link), the organization, the value, the probability, the close date and the Late marker if late.

**Dialogs**: the add and edit forms, the activity form and the delete confirmation. Each opens over the page, traps focus and closes with Escape.

**Not found**: an address that matches no page shows "Page not found" with a link to the Dashboard (R2). A record that does not exist shows a heading such as "Deal not found", the line "It may have been deleted." and a link back to its list. An address that cannot name a record, such as `/deals/abc`, shows the same without asking the server.

### 4.8 Visual design

**Fonts**

- Instrument Sans for headings, body text and labels.
- Instrument Serif for the wordmark and the one accent line on the Dashboard. Not for body text.
- JetBrains Mono for amounts, percentages, counts, dates and identifiers in tables and tiles.

**Colours (light mode)**

These are tokens on `:root`, in `frontend/src/styles/tokens.css`. Dark mode gives the same tokens other values (below). The brand skill gives the first set. The darker variants are added here so that small text passes contrast checks. The ratios are WCAG contrast ratios.

| Token | Hex | Used for | Text on it |
|---|---|---|---|
| Page | `#F0F4F5` | Page background | Midnight |
| Panel | `#FFFFFF` | Panels, cards, tables, dialogs | Midnight |
| Midnight | `#073B4C` | Text and headings. Won stage. | White, 12:1 |
| Sea Green | `#06D6A0` | New stage, primary buttons, Customer status, chart line | Midnight, 6.4:1 |
| Marigold | `#FFC145` | Qualified stage, Qualified status | Midnight, 7.5:1 |
| Coral | `#F78C6B` | Proposal stage, Lead status | Midnight, 5.1:1 |
| Cerulean | `#118AB2` | Negotiation chart fills and bars. No text on it. | Not for text |
| Cerulean dark | `#0E7090` | Negotiation stage label and buttons | White, 5.6:1 |
| Raspberry | `#EF476F` | Late dot and alert shapes. No text on it. | Not for text |
| Raspberry dark | `#B3173F` | Delete button fill. The Late text token has the same value in light mode. | White, 6.7:1 |
| Sea Mist | `#CDD8DB` | Lost stage, secondary buttons | Midnight, 8.3:1 |

Ink variants for text on white panels, where the brand's Sea Green, Marigold or Coral would otherwise be used for text:

- Sea Green ink `#05805F`, 4.9:1 on white
- Marigold ink `#8A5D00`, 5.8:1 on white
- Coral ink `#A34A24`, 5.9:1 on white

Rules that follow from these values:

- Cerulean and Raspberry with white text reach about 4:1. They are not used for small text. Use the dark variants instead.
- Stage colours are the same wherever a stage appears: New Sea Green, Qualified Marigold, Proposal Coral, Negotiation Cerulean, Won Midnight, Lost Sea Mist. A stage label that is text uses the dark variant where needed, so Negotiation labels use Cerulean dark.
- Sea Green, Marigold and Coral lead the multi-series sets, as the brand asks. Raspberry is not a stage colour. It means late or alert.

**Colours (dark mode)**

Dark mode sets `data-theme="dark"` on the `<html>` element. A second block in `tokens.css`, `:root[data-theme='dark']`, gives the tokens below their dark values. Light mode has no attribute, so `:root` alone applies. Every colour in the app, including hover shades, the dialog backdrop and the chart colours, is a token in `tokens.css`. No other file holds a colour value or checks the mode to pick one.

The brand gives the page and panel colours and Sea Mist as the ink. The other dark values are added here so that text passes the same contrast checks as light mode: at least 4.5:1 for text, and at least 3:1 for chart shapes and the focus ring against what they sit on. Ratios are against black panels unless stated.

| Token | Light | Dark | Used for in dark mode | Contrast in dark mode |
|---|---|---|---|---|
| Page | `#F0F4F5` | `#04232E` | Page background, pipeline lanes | Ink 11.2:1 |
| Panel | `#FFFFFF` | `#000000` | Panels, cards, tables, dialogs, the sidebar | Ink 14.4:1 |
| Ink | `#073B4C` | `#CDD8DB` | Text and headings | 14.4:1, 11.2:1 on Page |
| Ink 2 | `#3D5E68` | `#8FA6AD` | Secondary text | 8.2:1, 6.4:1 on Page |
| Sea Green ink | `#05805F` | `#06D6A0` | Sea Green text | 11.1:1 |
| Marigold ink | `#8A5D00` | `#FFC145` | Marigold text | 13.0:1 |
| Coral ink | `#A34A24` | `#F78C6B` | Coral text | 8.9:1 |
| Cerulean ink | `#0E7090` | `#5BC0E3` | Checkboxes and radio buttons. In light mode it is Cerulean dark | 10.1:1 |
| Late text | `#B3173F` | `#FF8FA8` | Late label text, field and form errors, failure messages, the invalid-field ring | 7.6:1 on Late tint |
| Late tint | `#FBE3EA` | `#3D0F1C` | Late label background | |
| Mist tint | `#E6EEF0` | `#12333E` | Row hover, filter tab hover, quiet fills | Ink 9.2:1, Ink 2 5.2:1 |
| Strong fill | `#073B4C` | `#CDD8DB` | Current sidebar link, chosen filter tab, skip link, chart tooltip | Its text, 12:1 light (white), 8.3:1 dark (Midnight) |
| Won | `#073B4C` | `#2C7D96` | Won stage: pill, bar, funnel | White text 4.7:1. 4.5:1 against Panel, 3.5:1 against Page |
| Gridline | `#CDD8DB` | `#24444F` | Chart gridlines | Decorative |
| Backdrop | `rgba(7, 59, 76, 0.45)` | `rgba(0, 0, 0, 0.7)` | Behind an open dialog | |

These stay the same in both modes, with the same text on them:

- Sea Green, Marigold, Coral and Sea Mist fills, with Midnight text (6.4:1, 7.5:1, 5.1:1 and 8.3:1). The primary button stays Sea Green with Midnight text; the secondary button stays Sea Mist with Midnight text.
- Cerulean as chart fills and the focus ring: 5.3:1 against Panel, 4.1:1 against Page.
- Cerulean dark and Raspberry dark fills with white text (5.6:1 and 6.8:1): the Negotiation label and the Delete button.
- Raspberry for the Late dot and alert shapes: 5.8:1 against Panel.
- The hover shades of the primary, secondary and Delete buttons (`#05C793`, `#BFCDD1`, `#9C1336`), now tokens.

Rules that follow:

- In light mode the ink variants are darker than the brand colours. In dark mode the brand's Sea Green, Marigold and Coral are already light enough for text on black, so the ink variants take the brand values, as the brand skill asks ("lighten them on dark ones"). Cerulean and Raspberry text use the lighter values above.
- Midnight cannot be the Won colour on a dark page, as it would barely show. Dark mode uses a lighter Midnight, `#2C7D96`, for Won, still with white text (decision 22).
- The Strong fill swaps: Midnight with white text in light mode, Sea Mist with Midnight text in dark mode.
- The page sets the CSS `color-scheme` to match the mode, so Chrome's own parts (scrollbars, date and time pickers, the checkbox and select controls) follow it too.

**Surfaces**

- Panels are rounded, about 14 px: white in light mode and black in dark mode, as the brand skill gives. They have no outline, no border and no shadow.
- Table rows are separated by space. A row shows the Mist tint on hover. There are no dividing lines at the top of the page or on one edge of a panel.
- The focus ring is a 3 px Cerulean ring outside the control.
- No gradients. Charts use flat fills.

**Charts**

- Revenue line: Sea Green line, 3 px, with a point for each month.
- Deals-won bars: Cerulean.
- Pipeline visual: one stacked bar in stage order (Sea Green, Marigold, Coral, Cerulean), with a tile under it for each stage that gives its name, value and count.
- Funnel: five horizontal bars, New to Won, centred on one axis, in the stage colours. Counts sit at the right in JetBrains Mono.
- Gridlines in the Gridline token. Axis labels in Ink, JetBrains Mono, 12 px. The tooltip uses the Strong fill.
- The line and bar charts each have a hidden table of their figures for screen readers. The pipeline visual and the funnel show their figures as text.
- Chart colours come from the tokens, in both modes. Recharts sets colours as SVG attributes, which cannot read CSS variables, so the Dashboard reads the token values from the page's computed style and draws the charts again when the mode changes. The stacked bar and the funnel are HTML blocks and use the tokens in CSS.

**Tone**

Plain business English. Short labels, such as "Add deal", "Save", "Cancel", "Delete", "Log activity" and "Mark done". No exclamation marks. Empty states state the fact, for example "No deals in this stage."

**Money and dates**

Amounts show the dollar sign, for example $12,500. Percentages show as 50%. Dates show as 23 Nov 2026. These follow R24.

**The Dark mode switch** (R25)

- A `<button role="switch">` with the visible label "Dark mode" and `aria-checked` set to the current mode. It sits at the foot of the sidebar panel, under the five links. Space and Enter toggle it, as for any button.
- The track is Sea Mist when off and Sea Green when on, with a Midnight knob, so it has the same look in both modes. The word "Dark mode" is always shown, so colour is not the only signal (R21).
- It has the usual focus ring.

### 4.9 Frontend structure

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
- The search box keeps its own text and updates the address 150 ms after the last key. Without this, fast typing lost letters. When the box loses focus, it updates the address at once instead, so a search still waiting cannot land after a click has opened a record and send the page back to the list.
- Changes to a table's settings build on each other until the page draws again. Leaving the search box for a column heading clears the search and sorts in one go, and the address keeps both.
- After a write, the app refreshes every query that the write could change: lists, detail pages, the pipeline, the dashboard and the timelines. With at most 1,000 contacts, a full refresh is fast enough.
- After a delete, the deleted record's own detail and timeline queries are marked stale but not fetched (`refreshAfterDelete` in `api.ts`), so the way back to the list asks the server for nothing that has gone. A later visit to the address asks again and shows "not found".
- Contact and organization edits send only the fields that changed.
- The pipeline is the exception to waiting for the server. A card move changes the board at once. `board.ts` computes the new board, then the move is sent, and the server's board replaces the local one. Only the reply to the latest move replaces the board, and never during a drag. Moves that overlapped end with a fetch of the server's board. If the server refuses the move, the board returns to its earlier state and a message says the move did not save.
- Keyboard moves on the board use dnd-kit's keyboard sensor for Space, Space and Escape. Each arrow key moves the card one place or one column on the board itself (`keyboardTarget` in `board.ts`), and the move is announced in dnd-kit's live region.
- Forms are plain controlled inputs. No form library is used.
- Links in table cells are plain links, opened by one handler on the table. This keeps the 1,000-contact table fast.
- There is no React `<StrictMode>`: the app is served in development mode (decision 13), where StrictMode renders everything twice.

Dark mode (R25):

- `theme.ts` reads and saves the choice. It is kept in the browser's `localStorage` under the key `accountable-theme`, as `light` or `dark`. A missing or unknown value means light. If `localStorage` cannot be read or written, the switch still works until the page is closed, and nothing is shown as an error.
- A small script in `index.html`, before the app loads, reads the saved choice and sets `data-theme` on `<html>`. The page then opens in the right mode with no flash of light mode (R25). It is the only script in `index.html` besides the app's entry point.
- The switch sets or removes `data-theme`, saves the choice and tells the Dashboard charts to read their colours again (4.8). Nothing else in the app knows the mode.
- Nothing is sent to the backend. The backend and the API do not change.

Shared pieces live in `ui/`: AppShell, with the Dark mode switch; Table (TanStack Table, with sortable headings and the Add button), SearchBox and FilterTabs; Dialog (wraps `<dialog>`) and ConfirmDialog; StagePill, StatusPill and LatePill; Timeline; ActivityForm, which the contact and deal pages both use; and Field, the labelled field with its error and the checks in 4.6, which all four forms use. Each page file in `pages/` holds its list, its detail view and its own record form. The pipeline page holds its board, its columns and its cards. Panels and stat tiles are CSS classes. The line and bar charts use Recharts directly; the stacked pipeline bar and the funnel are sized blocks.

### 4.10 Backend structure

- `crm/routes.py` is thin. It reads the request, calls a function in `records.py`, `activities.py`, `pipeline.py` or `dashboard.py`, and returns the response.
- The domain modules hold the reads and writes, using SQLAlchemy Core. Each write is one transaction, inside `db.write_transaction`, so writes take turns in the one process. SQLite's BEGIN IMMEDIATE would do the same across processes, but it needs raw SQL (decision 14).
- Startup (`main.py`) creates any missing tables. Then, if `app_state` has no `sample_data_loaded` flag, it loads the sample data and sets the flag.
- The database path is the value of `ACCOUNTABLE_DB_PATH` if set, or `data/accountable.db` at the repo root. `?` and `%` in the path are part of the file name. Tests and end-to-end runs set their own path. `db.py` reads it.
- The ports are 8000 and 5173 unless `ACCOUNTABLE_API_PORT` and `ACCOUNTABLE_WEB_PORT` are set. The frontend's proxy reads both. The end-to-end run sets them so it never meets `npm run dev`.
- Routes get today's date from a FastAPI dependency, `get_today`. Tests replace it with a fixed date through `app.dependency_overrides`. The domain functions take the date as an argument.

Clean-up on delete (R8), done in the same transaction as the delete:

- Organization: set `organization_id` to null on its contacts and deals. Then delete the organization.
- Contact: delete the activities with that `contact_id`. Set `contact_id` to null on its deals. Then delete the contact.
- Deal: delete the activities with that `deal_id` and the stage changes with that `deal_id`. Then delete the deal.

Pipeline move (`POST /api/pipeline/move`), in one transaction:

1. Load the deal and note its current stage and position.
2. If the stage changes:
   - set the probability with `probability_after_stage_change` (R13);
   - if the target is Won or Lost, set the close date to today (R14);
   - add a stage change row (R12);
   - if the target is Won, make the main contact a customer when it is a lead or qualified (R14).
3. Remove the card from its old column. Renumber the old column's positions from 0.
4. Insert the card into the target column at `position`, clamped to the column's range. Renumber the target column's positions from 0.
5. Return the whole board.

A move within the same column runs steps 3 and 4 only.

`PATCH /api/deals/{id}` follows the same stage rules when the stage changes. A new position is placed at the bottom of the column.

### 4.11 Sample data

The sample data is generated with a fixed random seed, so every run gives the same records. Dates are set relative to the day the data loads, so the app always looks current. All names are invented.

- 20 organizations in six industries: software, manufacturing, retail, healthcare, logistics and professional services.
- 55 contacts: 15 leads, 10 qualified and 30 customers. 5 contacts have no organization.
- 60 deals, with values from $3,000 to $60,000:
  - 24 won deals, with at least one in each of the last 12 calendar months;
  - 8 lost deals in the past months;
  - 28 open deals across the open stages, with close dates in the coming months;
  - 4 of the open deals have a close date 5 to 30 days ago, so they are late;
  - some deals with no main contact or no organization.
- Stage change entries for every deal that has moved stage.
- 120 activities of all three types, including 6 follow-ups due in the next seven days, 4 overdue follow-ups, and some follow-ups already done.

Reset (R19) replaces all of this. A larger profile, with 500 deals and 1,000 contacts, is used for the capacity tests (R22). It is available as `npm run seed -- --yes --profile large`.

### 4.12 Commands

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
- **CI (`.github/workflows/ci.yml`):** one job, `check`, on every push to any branch, with no secrets. It installs gitleaks (a pinned release, checked against its checksums) and scans the whole history and the files first, so a leaked secret fails the run straight away. Then it installs Node 26 and the latest uv, runs `npm ci` and `npm run check`, with the Google Chrome already on GitHub's runner. If the run fails, it uploads the Playwright HTML report and test results (`e2e/.tmp/playwright-report/`, `e2e/.tmp/test-results/`).
- **Claude Code Stop hook (`.claude/hooks/check-on-stop.sh`):** when the agent finishes a turn, it runs `npm run check:quick` and sends any failure back to the agent to fix. It blocks once: when the agent is already continuing because of the hook, it lets it stop.
- **Claude Code PreToolUse hook (`.claude/hooks/block-env-edit.sh`):** blocks any edit to `.env` or `.env.*` (not `.env.example`), by the file tools or by a Bash command that writes to one.

Prerequisites: Node.js 24 or later (26 is the current LTS), uv, Google Chrome for the end-to-end tests, and gitleaks for `npm run check`. uv installs Python 3.12 if it is missing; `.python-version` names the version. The first `npm run dev` installs the Python packages through `uv run`.

### 4.13 Testing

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

The choices behind the design, with the reason for each. A change that reverses one updates it here.

1. **Stage change by drag or by edit.** The stage's usual probability applies. A probability typed in the same save is kept (R13).
2. **Close date on Won or Lost.** Set to today, unless the same save sets a date (R14).
3. **Activities belong to one record.** An activity sits on a contact or on a deal. The contact timeline shows the contact's own activities and the stage changes on its deals. An activity logged on a deal does not appear on the contact's timeline.
4. **Deals may have no organization and no main contact**, because deleting either one clears the link (R8).
5. **A single name field for contacts.**
6. **"Coming up" means today through seven days from today**, inclusive (R10).
7. **Lost deals are left out of the funnel.** Lost is an end state, not a stage further on.
8. **Stage colours.** The funnel and the pipeline use Sea Green, Marigold, Coral and Cerulean in that order. Won is Midnight (a lighter Midnight in dark mode, decision 22) and Lost is Sea Mist. That keeps Raspberry for late and alert signals. The brand skill puts Raspberry fifth in a set of five, but a Raspberry Won bar would read as an alert.
9. **Chart types.** Line for revenue won per month. Bar for deals won per month. Stacked bar for open value by stage. Funnel for the cumulative counts.
10. **Search and sort happen on the server.** Lists return every match, which is at most 1,000 rows, so there is no paging.
11. **Sample data dates are relative** to the day the data loads.
12. **Reset asks for confirmation.** `--yes` skips the question.
13. **Development mode serves the app.** Vite (port 5173) serves the frontend and FastAPI (port 8000) serves the backend. There is no production build.
14. **No database cascades.** Clean-up on delete happens in the domain modules (4.10). The code needs no SQL text.
15. **Defaults.** A new contact is a lead. A new deal's close date is 30 days from today, or today if it is added at Won or Lost (R14). The deal form shows today for Won or Lost until a date is typed. A deal added from the Deals page starts at New.
16. **Accessibility.** Beyond keyboard use and labels, Accountable has visible focus, announced errors and automated axe checks (R21).
17. **Money shows the dollar sign on every amount.** Headings and chart titles that show amounts also say USD (R24).
18. **Darker text variants.** The colour table in 4.8 adds darker variants of Cerulean and Raspberry, and ink variants of Sea Green, Marigold and Coral, so small text passes contrast checks.
19. **Dashboard and pipeline design.** Mockup option D (`docs/mockups/option-d.html`) was chosen from the four mockups in `docs/mockups/`. Its layout is used in 4.7 and 4.8. Options A to C stay in the repo for reference.
20. **Package layout.** The backend has one package for the CRM, `backend/app/crm/`, so a later area such as ERP can sit beside it. The backend has two layers: thin routes, and domain modules that hold the reads and writes. There is no repository layer, no generic CRUD base and no dependency container. The frontend keeps shared pieces in `ui/` and each section's page, forms and detail views in `pages/`. A shared helper is extracted only when a third case needs it, as `ui/Field.tsx` is for the four forms.
21. **Quality checks, and one lint exception.** `npm run check` (4.12) must pass before work is done, and no rule is weakened without the owner's approval. The frontend uses TypeScript 6.0 until typescript-eslint supports TypeScript 7. The one approved exception is in `ui/Table.tsx`: the table's single delegated click handler for the links in its cells (R22) turns off jsx-a11y's `click-events-have-key-events` and `no-noninteractive-element-interactions` on that line only. The table is not interactive itself; the links are, and they work from the keyboard.
22. **Dark mode colours.** The brand skill gives the dark page (`#04232E`), pure black panels and Sea Mist as the ink, and they are used as given. The rest of the dark values in 4.8 are added to pass the contrast rules. Won becomes `#2C7D96`, a lighter Midnight, because Midnight barely shows on the dark page; it keeps white text and still reads as the end of the pipeline, not as an alert.
23. **Dark mode lives in the tokens.** Both modes give values to the same tokens in `tokens.css`, switched by `data-theme` on `<html>`. Components use tokens only, so a colour changes in one place and no component checks the mode. The charts read the tokens too (4.8).
24. **The choice is kept in the browser.** `localStorage` needs no backend change and fits one person on one computer. A choice kept on the server, for several people or several browsers, waits for sign-in. Following the computer's own dark mode setting is not built: light stays the default until the person chooses.

## 6. Acceptance criteria

Accountable works when all of these are true. Section 4.13 and section 7 check them. Which of them have been checked, and when, is in [STATUS.md](STATUS.md).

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

Run on each of Mac, Linux and Windows, in Google Chrome. Record the date and the result in [STATUS.md](STATUS.md).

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
