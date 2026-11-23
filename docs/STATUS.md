The MVP is built from `docs/plan.md`, Phases 0 to 9. Every automated test passes on Mac. Phase 10 (the brand check and the manual sign-off on Mac, Linux and Windows) is still to do.

## How to run Accountable

Prerequisites: Node.js 24 or later (26 is the current LTS), [uv](https://docs.astral.sh/uv/), and Google Chrome. uv installs Python 3.12 if it is missing.

First time only, in the repo folder:

```
npm install
```

Start the app:

```
npm run dev
```

Then open http://localhost:5173. It lands on the Dashboard. The first start creates `data/accountable.db` and fills it with the sample data. Stop with Ctrl+C. Changes are kept between starts.

Reset the data to the sample data:

```
npm run seed
```

It asks first. `npm run seed -- --yes` skips the question. `npm run seed -- --yes --profile large` loads 500 deals and 1,000 contacts, for capacity checks.

Run every test (Vitest, pytest, then Playwright in the installed Chrome):

```
npm test
```

The end-to-end tests start their own servers on ports 8010 and 5180 (and 8020 and 5190 for the restart test) and use databases in `e2e/.tmp/`, so they never touch `data/accountable.db` and can run while `npm run dev` is running.

## Done so far

- Day 2 setup: Claude Code project settings (`.claude/settings.json`) with permission rules, the `frontend-design` plugin enabled, the Playwright MCP server (`.mcp.json`), and a project `brand` skill (`.claude/skills/brand/SKILL.md`).
- Day 3 intent: `docs/intent.md` refined through an interview and committed on the `mvp` branch (f4ca2af).
- Day 3 spec: `docs/spec.md` written from the intent and the tech stack, committed on the `mvp` branch (95c072a), then updated to follow option D (c1344bc).
- Day 3 mockups: four dashboard and pipeline mockups in `docs/mockups/` (`option-a` to `option-d`), each with screenshots. Option D was chosen. Committed on the `mvp` branch (c1344bc).
- Day 3 plan: `docs/plan.md` gives the files that change, the phases, the risks and the proof (tests), and maps every spec ID to a phase (e2af31e).
- Day 3 build, 23 Nov 2026, Phases 0 to 9 of `docs/plan.md`. Not committed yet.
  - Backend (`backend/app/`): the six tables, the pure rules, the record, activity, pipeline and dashboard modules, the sample data and the reset command. No raw SQL.
  - Frontend (`frontend/src/`): the app shell, the Organizations, Contacts and Deals pages with their forms and detail views, the Pipeline board (mouse and keyboard), and the Dashboard as in option D.
  - Tests: 263 pytest tests, 81 Vitest tests and 56 Playwright tests (the journeys in plan 4.3, axe scans, the 1280 px layout check, the keyboard-only pass and the speed check). All pass on Mac with Chrome 157.0.8103.79 and Playwright 1.65.1 (pinned).
  - Speed (R22), measured by `performance.spec.ts`: every screen shows its main content in under 0.25 s with the sample data and under 0.5 s with 500 deals and 1,000 contacts.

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

## Still to do (Phase 10 and checks tests cannot cover)

- Run `npm install`, `npm run dev` and `npm test` on Linux and Windows (plan Phase 0 and Phase 9). Only Mac has been checked.
- The manual checklist in spec section 7, by a person, in Chrome on Mac, Linux and Windows. Record the date and the result here.
- Judge each screen by eye against option D and the brand (criterion 7).
- Check the keyboard announcements on the Pipeline with a screen reader on each operating system.
- Turn off the Wi-Fi and check that the app still runs (R23). The e2e guard already fails any request to another host.
