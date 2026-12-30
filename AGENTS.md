# Accountable

SIDENOTE: this repo is part of a course by Ed Donner. If the student needs help, read `course/for_agents/`

## Where to find things

Read `docs/spec.md` first. It is a short summary of the whole product as it stands today, with an index of the area files in `docs/specs/`, which hold the detail. Then read only the area files the current change touches.

Keep the spec up to date in the same change: update every area file the change affects, and `docs/spec.md` too when the summary or the index changes.

- `docs/STANDARDS.md`: how code is written in this repo. Follow it in every change
- `docs/TECH_STACK.md`: the stack
- `docs/STATUS.md`: what's done so far
- `docs/REVIEW.md`: the review policy
- `docs/IMPROVE.md`: improving the harness. Follow it at Deploy, after the review fixes and before the merge

Each change has its own folder, `docs/changes/<branch name>/`, named after its git branch, with its `intent.md` and `plan.md`. Read only the folder for the current branch (`git branch --show-current`). The other folders are records of past changes, such as `docs/changes/mvp/` for the first build. Don't read them unless asked.

Update `docs/STATUS.md` when you finish a piece of work. If the work changes code that the change's `plan.md` doesn't list, such as a fix found while testing, also update the spec's area file (`docs/specs/`) and add the file to the plan's table in the same piece of work. On both the MVP and dark mode, a fix recorded only in STATUS.md became a review finding.

When a change makes a line in `docs/STATUS.md` or `docs/TECH_STACK.md` untrue, such as something still to do, correct that line in the same piece of work. Stale lines became review findings on both the MVP and multi-user.

## Tests

Before you call a piece of work done, run `npm run check` from the repo root. It runs every check and fails if any of them fails: Prettier and ESLint, ruff, `tsc` and ty, gitleaks, then `npm test` (Vitest and pytest, each with at least 80% unit test coverage, then Playwright in the installed Chrome). Fix every failure until it passes, without weakening any rule, and report the result. If a rule doesn't suit this project, ask the owner first.

CI on GitHub runs `npm run check:quick`, without the end-to-end tests, so your local `npm run check` is the only run of them. Run it before every merge.

Hooks: `git commit` runs a lefthook pre-commit hook (format, lint, types, gitleaks). When you finish a turn, a Claude Code hook runs `npm run check:quick` and sends you any failure to fix. Another blocks any edit to `.env`. Don't skip or work around them.

Run one check at a time in this folder. Two at once share the coverage folder, and one fails with "already in use". The hook at the end of a turn is a check too, so wait for your own run to finish before you end the turn. It also reads files that another agent is still changing, so run a failed test again on the finished code before you fix anything.

An end-to-end test that fails only sometimes has a race, in the app or in the test. Read its trace in `e2e/.tmp/test-results/` and find the cause before you run it again. This happened on both dark mode and multi-user.

To run one part while you work:

- `npm run check:quick`: every check except the end-to-end tests
- `npm run format`: fixes the formatting
- `npm run lint`: Prettier, ESLint and ruff
- `npm run check:secrets`: gitleaks
- `npm run test:web`: frontend unit tests (Vitest)
- `npm run test:api`: backend tests (pytest)
- `npm run test:e2e`: end-to-end tests (Playwright). They start their own servers and use their own database, so `npm run dev` can stay running.
- `npm run typecheck`: `tsc` and ty
