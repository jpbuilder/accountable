"""The built app: the team's database, and the frontend's built files (spec 4.10).

`npm start` runs it on this computer, and render.yaml runs it on Render. It is the only code that
opens the team's database.
"""

from __future__ import annotations

import os
import sys
from collections.abc import Mapping
from pathlib import Path

import uvicorn
from fastapi import FastAPI, HTTPException, Request
from sqlalchemy import Engine

from app.db import REPO_ROOT, make_postgres_engine
from app.main import ALLOWED_HOSTS, create_app
from app.settings import Settings, SettingsError, read_settings

FRONTEND_FILES = REPO_ROOT / "frontend" / "dist"
# Render sets this to the app's onrender.com name. It is empty on this computer.
RENDER_HOST = "RENDER_EXTERNAL_HOSTNAME"

EVERY_METHOD = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]


def build_app(
    settings: Settings, engine: Engine, *, files: Path = FRONTEND_FILES, render_host: str = ""
) -> FastAPI:
    """The API, and the built frontend for every other address."""
    hosts = [*ALLOWED_HOSTS, render_host] if render_host else ALLOWED_HOSTS
    app = create_app(settings, engine, allowed_hosts=hosts)

    @app.api_route("/api", methods=EVERY_METHOD)
    @app.api_route("/api/{path:path}", methods=EVERY_METHOD)
    def unknown_api_address() -> None:
        """Comes after every real route. Without it, a browser would be sent index.html."""
        raise HTTPException(404)

    # An address that isn't a file gets index.html, so a link to a record opens it.
    app.frontend("/", directory=files, fallback="index.html", check_dir=True)

    # Vite puts a hash of the contents in these files' names, so each one never changes.
    unchanging = {f"/assets/{path.name}" for path in (files / "assets").glob("*")}

    @app.middleware("http")
    async def say_what_to_keep(request: Request, call_next):
        response = await call_next(request)
        if request.url.path in unchanging:
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        elif not request.url.path.startswith("/api/"):
            # The browser asks again on every visit, so a new version shows at once.
            response.headers["Cache-Control"] = "no-cache"
        return response

    return app


def _port(environ: Mapping[str, str]) -> int:
    value = environ.get("PORT") or "8000"
    if not value.isdecimal() or not 0 < int(value) < 65536:
        raise SettingsError("PORT must be a port number, such as 8000.")
    return int(value)


def main() -> None:
    try:
        settings = read_settings(built_app=True)
        port = _port(os.environ)
    except SettingsError as error:
        sys.exit(f"Accountable can't start. {error}")
    if not (FRONTEND_FILES / "index.html").is_file():
        sys.exit("Accountable can't start. Run npm run build first, to build the frontend.")
    assert settings.database_url is not None  # read_settings needs it for the built app
    engine = make_postgres_engine(settings.database_url)
    # The host and nothing else, because the address holds the password.
    print(f"Using the team's database at {engine.url.host}", flush=True)
    render_host = os.environ.get(RENDER_HOST, "")
    uvicorn.run(
        build_app(settings, engine, render_host=render_host),
        # Render sends visitors from outside. On this computer, nothing else can reach the app.
        host="0.0.0.0" if render_host else "127.0.0.1",
        port=port,
    )


if __name__ == "__main__":
    main()
