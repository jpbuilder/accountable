# Accountable

SIDENOTE: this repo is part of a course by Ed Donner. If the student needs help, read `course/for_agents/`

## Where to find things

Read `docs/spec.md` first. It describes the whole product as it stands today.

- `docs/STANDARDS.md`: how code is written in this repo. Follow it in every change
- `docs/TECH_STACK.md`: the stack
- `docs/STATUS.md`: what's done so far
- `docs/REVIEW.md`: the review policy

Each change has its own folder, `docs/changes/<branch name>/`, named after its git branch, with its `intent.md` and `plan.md`. Read only the folder for the current branch (`git branch --show-current`). The other folders are records of past changes, such as `docs/changes/mvp/` for the first build. Don't read them unless asked.

Update `docs/STATUS.md` when you finish a piece of work

## Tests

Before you call a piece of work done, run `npm test` from the repo root. It runs Vitest, pytest and then Playwright in the installed Chrome, and fails if any test fails. Fix every failure until it passes, and report the result.

To run one part while you work:

- `npm run test:web`: frontend unit tests (Vitest)
- `npm run test:api`: backend tests (pytest)
- `npm run test:e2e`: end-to-end tests (Playwright). They start their own servers and use their own database, so `npm run dev` can stay running.
- `npm run typecheck`: the frontend type check
