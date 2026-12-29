# Running and data

Starting the app, the sample data, saving, reset, speed and platform. Part of [the spec](../spec.md), which has the index.

## Requirements

**R1. One command starts the app.** `npm run dev` starts the backend and the frontend. It works the same on Mac, Linux and Windows. The first-time setup steps are in [STATUS.md](../STATUS.md). The app opens at `http://localhost:5173` and lands on the Dashboard.

**R3. Sample data on first start.** When the database is new, the app loads the sample data (4.11). Every section then has records to look at.

**R18. Changes are kept.** Each change is saved as soon as the person saves it. Changes are still there after a browser refresh and after the app restarts. Sample data loads only when the database is new. Deleting records does not bring the sample data back.

**R19. Reset.** `npm run seed` replaces all data with the sample data. It asks the person to confirm first. `npm run seed -- --yes` skips the question.

**R22. Speed and capacity.** Each screen shows its main content within one second on a laptop with the sample data. The app handles up to 500 deals and 1,000 contacts at the same speed.

**R23. Platform, offline and currency.** The app runs in Google Chrome on Mac, Linux and Windows. Other browsers are not supported. It needs no internet connection. The fonts ship with the app, and the app makes no request to any other host. All money is in US dollars.

## 4.3 Data model

**app_state**: key, value. Holds the flag that records that the sample data has loaded.

## 4.10 Startup, database path and ports

- Startup (`main.py`) creates any missing tables. Then, if `app_state` has no `sample_data_loaded` flag, it loads the sample data and sets the flag.
- The database path is the value of `ACCOUNTABLE_DB_PATH` if set, or `data/accountable.db` at the repo root. `?` and `%` in the path are part of the file name. Tests and end-to-end runs set their own path. `db.py` reads it.
- The ports are 8000 and 5173 unless `ACCOUNTABLE_API_PORT` and `ACCOUNTABLE_WEB_PORT` are set. The frontend's proxy reads both. The end-to-end run sets them so it never meets `npm run dev`.

## 4.11 Sample data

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

## 5. Design decisions

11\. **Sample data dates are relative** to the day the data loads.

12\. **Reset asks for confirmation.** `--yes` skips the question.

13\. **Development mode serves the app.** Vite (port 5173) serves the frontend and FastAPI (port 8000) serves the backend. There is no production build.
