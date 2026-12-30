# Running and data

Starting the app, on this computer and on the web, the settings, the sample data, saving, reset, the team's time zone, speed and platform. Part of [the spec](../spec.md), which has the index.

## Requirements

**R1. One command starts the app.** `npm run dev` starts the backend and the frontend. It works the same on Mac, Linux and Windows. The first-time setup steps, which include the sign-in settings (4.14), are in [STATUS.md](../STATUS.md). The app opens at `http://localhost:5173`, asks the person to sign in (R26) and lands on the Dashboard. If a setting it needs is missing, it stops and names the setting.

**R3. Sample data on first start.** When the database is new, the app loads the sample data (4.11). Every section then has records to look at. This is true of the local file and of the team's database.

**R18. Changes are kept.** Each change is saved as soon as the person saves it. Changes are still there after a browser refresh and after the app restarts. Sample data loads only when the database is new. Deleting records does not bring the sample data back.

**R19. Reset.** `npm run seed` replaces all data in the local file with the sample data. It asks the person to confirm first. `npm run seed -- --yes` skips the question. It never touches the team's database, whatever the settings say.

**R22. Speed and capacity.** Each screen shows its main content within one second on a laptop with the sample data. The app handles up to 500 deals and 1,000 contacts at the same speed. On the web, this applies once the app is awake: on Render's free plan it sleeps after 15 minutes without a visit, and the next visit takes about a minute.

**R23. Platform, connection and currency.** The app is used in Google Chrome on Mac, Linux and Windows. Other browsers are not supported. It needs an internet connection, for Supabase. The fonts ship with the app, and the browser makes no request to any host but the app's own and the Supabase project's. All money is in US dollars.

**R30. One time zone for the team.** The whole team shares one time zone, kept in a setting (4.14). It decides what "today" is, wherever the server or the person is: for late deals, follow-ups, the Dashboard's months, the default close dates and the close date set at Won or Lost. Times of day still show in each person's own time zone (R24).

**R32. The team's app on the web.** The team opens Accountable at its onrender.com address, over HTTPS, and shares one set of records. The same built app can be run on this computer with `npm start`, where it opens the team's records too.

## 4.3 Data model

**app_state**: key, value. Holds the flag that records that the sample data has loaded.

## 4.10 Startup, database path and ports

There are two ways to run the app. Which one is started decides the database, so no setting can point development at the team's records.

| | Development | The built app |
|---|---|---|
| Started by | `npm run dev` | `npm start` on this computer; `render.yaml` on Render |
| Entry point | `app.main` | `app.serve` |
| Database | The local SQLite file, even when `DATABASE_URL` is set | Postgres on Supabase, from `DATABASE_URL` |
| Frontend | Vite | FastAPI serves the built files from `frontend/dist` |
| Address | `http://localhost:5173` | `http://localhost:8000`, or the onrender.com address |

- Startup brings the database's tables up to date with the migrations (4.3). Then, if `app_state` has no `sample_data_loaded` flag, it loads the sample data and sets the flag. On Postgres, two copies of the app starting together take turns, so the sample data loads once.
- The built app says which database host it uses when it starts, and never the password.
- In development, the database path is the value of `ACCOUNTABLE_DB_PATH` if set, or `data/accountable.db` at the repo root. `?` and `%` in the path are part of the file name. Tests and end-to-end runs set their own path. `db.py` reads it.
- In development, the ports are 8000 and 5173 unless `ACCOUNTABLE_API_PORT` and `ACCOUNTABLE_WEB_PORT` are set. The frontend's proxy reads both. The end-to-end run sets them so it never meets `npm run dev`. The built app uses `PORT`, which Render sets, or 8000.

## 4.11 Sample data

The sample data is generated with a fixed random seed, so every run gives the same records. Dates are set relative to the day the data loads, in the team's time zone, so the app always looks current. All names are invented. Every record is added by "Sample data" (R27).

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

## 4.14 Settings

Settings are environment variables. On this computer they live in `.env`, which git ignores and only the owner edits. The npm scripts read it; the tests don't. `.env.example` lists the names with no values. On Render, the Supabase ones are entered in its dashboard and the time zone is in `render.yaml` (4.15).

| Setting | What it is | Development | The built app |
|---|---|---|---|
| `SUPABASE_URL` | The Supabase project's address | Needed | Needed |
| `SUPABASE_PUBLISHABLE_KEY` | The project's publishable key, which starts with `sb_publishable_` and is public by design. Any other key is refused, so a secret key can't reach the browser | Needed | Needed |
| `DATABASE_URL` | The team's Postgres database: the address of Supabase's session pooler, as Render can't use the direct one. In the password, an `@` is written as `%40` and a `%` as `%25`. An address with more than one `@`, or no user name, is refused, because part of the password could then show in the log | Ignored | Needed |
| `ACCOUNTABLE_TIMEZONE` | The team's time zone, by its standard name, such as `America/New_York` | This computer's, unless set. Needed on Windows, where Python can't tell the zone's standard name | Needed |

The app stops at startup when a setting it needs is missing or can't be used. The message names the setting and never shows its value.

## 4.15 The team's app on Render

- `render.yaml` describes one web service on the free plan. FastAPI serves the built frontend and the API from one address.
- Render deploys `main` once CI passes. It builds the frontend, installs the Python packages, then starts `app.serve`. The migrations run at startup.
- The three Supabase settings are entered in Render's dashboard. `render.yaml` names them and holds no value for them. The time zone is written in the file.
- Render checks `/api/health` before it sends visitors to a new version. The old version runs until then.
- In Supabase, sign-up is turned off (R26), and so is the project's own data API, which Accountable doesn't use. Only the backend reaches the database.
- The free plans have limits. Render's app sleeps (R22), and Supabase pauses a project left unused for about a week until the owner resumes it.

## 5. Design decisions

11\. **Sample data dates are relative** to the day the data loads.

12\. **Reset asks for confirmation.** `--yes` skips the question.

13\. **Two ways to run, chosen by the command.** In development, Vite (port 5173) serves the frontend and FastAPI (port 8000) serves the backend, on local data. The built app is one FastAPI server on the team's data. The command decides, not a setting, so a value in `.env` can't send test records to the team.

29\. **One time zone for the team.** A deal is late for everyone at the same moment, and the Dashboard's months are the same for everyone. The server's own clock is on UTC, which would change the day in the middle of an American evening.

30\. **The free plans are enough for a small team.** The cost is the wait after a quiet spell (R22). Moving to a paid plan changes `render.yaml`, not the app.
