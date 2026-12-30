This project will use the following high level technical stack:

1. Node.js 26, the current LTS (24 or later works) / TypeScript for the frontend, using React and Vite, in `frontend/`
2. Python 3.12 for the backend using uv, with FastAPI, in `backend/`, with `pyproject.toml` and `uv.lock` at the repo root

The frontend gets its data from the backend's JSON API. The backend uses SQLAlchemy Core with no raw SQL, and Alembic for changes to the tables. In development the data is in a local SQLite file. The team's app keeps it in Postgres on Supabase, through psycopg. A new database is filled with the sample data.

Prefer popular, well-supported libraries to custom code, such as for the data tables, the charts and the drag-and-drop pipeline. Don't hand-roll what a mature library does well.

Supabase provides sign-in, with emails and passwords, and the team's database. The browser signs in through `@supabase/auth-js`, and the backend checks each request's token with PyJWT. The team's app is set up to run on Render's free plan as one web service, described in `render.yaml`: FastAPI serves the built frontend and the API.

Commands are npm scripts in a `package.json` at the repo root, with `frontend/` as an npm workspace, so they work the same on Mac, Linux and Windows:

- `npm run dev` starts the backend and the frontend together, on the data on this computer
- `npm run build`, then `npm start`, runs the built app on the team's data in Supabase
- `npm run check` runs every check and test, and `npm test` only the tests. Both fail if anything fails
- `npm run seed` resets the data on this computer to the sample data

`docs/STATUS.md` says how to run the app. `README.md` is the course's own guide, so leave it as it is.

Testing will cover:

1. Unit tests for the frontend, using Vitest
2. Unit tests for the backend, using pytest
3. End-to-end tests of the whole app in a browser, in `e2e/`, using Playwright Test (`@playwright/test`) with the installed Google Chrome. They start the app themselves, so `npm test` needs nothing else running.

The tests use a database of their own, and a stand-in for Supabase's sign-in, so running them never changes your data or the team's.
