// `npm run dev:check`: the app for ui-check, signed in against the stand-in for Supabase Auth
// (spec 4.12, 4.13). It has ports of its own, so `npm run dev` and the end-to-end tests can run
// beside it, and a scratch database, which starts again from the sample data each time.
//
// It opens at http://localhost:5200. Sign in as jane.smith@example.com, with the PASSWORD in
// backend/tests/fake_auth.py. Stop it with Ctrl+C.

import concurrently from 'concurrently';
import { rmSync } from 'node:fs';
import path from 'node:path';
import { AUTH_COMMAND, WEB_COMMAND, apiCommand, repoRoot, serverEnv } from './playwright.config.ts';

const API_PORT = 8050;
const WEB_PORT = 5200;
const AUTH_PORT = 8051;
const DB_PATH = path.join(repoRoot, 'e2e', '.tmp', 'dev-check.db');

// The app loads the sample data when the file is new.
for (const suffix of ['', '-journal']) rmSync(`${DB_PATH}${suffix}`, { force: true });

const env = serverEnv({ apiPort: API_PORT, webPort: WEB_PORT, authPort: AUTH_PORT, dbPath: DB_PATH });

const { result } = concurrently(
  [
    { name: 'auth', command: AUTH_COMMAND, env },
    { name: 'api', command: apiCommand(API_PORT), env },
    { name: 'web', command: WEB_COMMAND, env },
  ],
  { cwd: repoRoot, killOthersOn: ['failure', 'success'], prefixColors: ['magenta', 'cyan', 'green'] },
);

// Stopping it with Ctrl+C ends the servers too, which is not worth an error's stack trace.
result.catch(() => {
  process.exitCode = 1;
});
