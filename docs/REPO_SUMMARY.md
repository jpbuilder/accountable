# Accountable repository summary

This summary is written in ASD-STE100 style. It is a snapshot of the repository at commit `df018c2` (Day 2 Setup), written on 2026-11-22.

## 1. What the repository is

This is a course repository. The course is "AI SDLC: The AI-Native Software Engineer in the Agentic Era". [README.md](../README.md) describes it.

The course project is Accountable. Accountable is a business management system. It starts as a sales CRM. It grows into a Business OS with ERP.

## 2. Current state

- The application code does not exist yet. There is no `frontend/` folder, no `backend/` folder, no `package.json` and no tests.
- Day 2 setup is complete. It adds Claude Code settings, the Playwright MCP server, the `brand` skill and the frontend-design plugin.
- The last commit on `main` is `df018c2 Day 2 Setup`.
- Two files have uncommitted changes: [.claude/settings.json](../.claude/settings.json) and [docs/STATUS.md](STATUS.md).

## 3. Repository layout

| Path | Contents |
|---|---|
| `docs/` | Project documents: [intent.md](changes/mvp/intent.md), [TECH_STACK.md](TECH_STACK.md), [STATUS.md](STATUS.md) |
| `AGENTS.md` | Instructions that the coding agent reads at the start of each session |
| `.claude/` | Claude Code settings and the `brand` skill |
| `.mcp.json` | Playwright MCP server, version 0.0.86 |
| `course/` | Course guides, daily instructions, a Supabase check script |
| `community_contributions/` | Student work, in three folders: `sarvjot23`, `verbodh-pte`, `SabiMantock` |
| `assets/` | An image used in the README |

## 4. What Accountable must do

Source: [docs/intent.md](changes/mvp/intent.md), now in `docs/changes/mvp/`.

- One salesperson uses Accountable on their own computer. The sales team joins later.
- Five sections: Dashboard, Organizations, Contacts, Deals, Pipeline.
- Four record types: Organization, Contact, Deal, Activity.
- A deal has one of six stages: New, Qualified, Proposal, Negotiation, Won, Lost.
- Each stage has a usual probability of close. A deal takes that probability when it changes stage.
- Expected revenue is the deal value times its probability of close.
- Every table has search, sort, add, edit and delete. Delete asks first.
- On the Pipeline, the user drags a deal card to change its stage or its place in a column.
- An activity can have a follow-up date. The Dashboard shows the follow-up until it is marked done.
- A stage change adds a timeline entry by itself.
- The app includes sample data. One command resets the data to the sample data.
- The app runs locally with no internet connection. One command starts it on Mac, Linux and Windows.
- Changes stay after a refresh and after a restart.
- All money values are in US dollars.

Not in the MVP: sign-in, user accounts, several users, dark mode, a phone layout, AI features, email, calendar or phone integrations, other currencies, reports beyond the Dashboard, tags, custom fields, changing pipeline stages, import and export.

Success criterion 8: someone must use the app end to end in a real browser, with no console errors. Passing tests is necessary, but not enough.

## 5. Technology

Source: [docs/TECH_STACK.md](TECH_STACK.md).

- Frontend: TypeScript, React and Vite, on Node.js 26. Node.js 24 or later also works. Folder: `frontend/`.
- Backend: Python 3.12, uv and FastAPI. Folder: `backend/`.
- Database: a local SQLite file, accessed with SQLAlchemy Core. The code must not use raw SQL.
- The database gets sample data when it is new.
- Use popular libraries for tables, charts and drag and drop. Do not write custom code for these.
- Root npm commands: `npm run dev` starts both servers. `npm test` runs all tests. `npm run seed` resets the data.
- Tests: Vitest for the frontend, pytest for the backend, and Playwright Test for end-to-end tests in `e2e/`. The end-to-end tests use installed Google Chrome and their own database.
- Later: Supabase for sign-in and the database, and deployment to Render.

## 6. Claude Code configuration

- [.claude/settings.json](../.claude/settings.json): turns on the frontend-design plugin (uncommitted). Allows `npm test` and the Playwright MCP server. Asks before `git push`. Denies reading `.env`.
- [brand skill](../.claude/skills/brand/SKILL.md): use it for any UI work.
  - Fonts: Instrument Sans for headings and body, Instrument Serif for accents, JetBrains Mono for code and numbers.
  - Colors: Sea Green, Marigold and Coral when three items sit side by side. Cerulean and Raspberry come after them.
  - Light mode page background is `#F0F4F5`. Panels are white.
  - Tone: plain business English. No exclamation marks.

## 7. Course material

- Week 1, "Ready for industry today": the MVP (Day 3), a harness with dark mode (Day 4), subagents, then sign-in and deployment (Day 5).
- Week 2, "Positioned for the industry of the future": team work, large codebases, cloud agents building accounting features, and a capstone AI Copilot.
- Each build day has an instructor branch, such as `week1day3-end`. Students start from `main`.
- Students on free or cheap models follow [course/cheap_llm_instructions/](../course/cheap_llm_instructions/). That route builds a smaller CRM.
- The coding agent reads [course/for_agents/](../course/for_agents/) to help students. [AGENT_COURSE_GUIDE.md](../course/for_agents/AGENT_COURSE_GUIDE.md) is the entry point.
- Students share work through a pull request to `community_contributions/`.

## 8. Points to check

- The first line of [docs/STATUS.md](STATUS.md) says the project has not started. The same file lists Day 2 as done. Change the first line when Day 3 work begins.
- Commit the two uncommitted files before you switch branches.
- `.claude/settings.local.json` holds personal settings. It is in `.gitignore`. It was not read for this summary.

## 9. What was not read in full

The project documents, the configuration files, the README, the course setup guide and the agent course guide were read in full.

The headings only were read for the daily instruction files, the agent week guides and the student contributions.
