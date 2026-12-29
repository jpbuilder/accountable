"""The FastAPI app. Startup brings the tables up to date, then loads the sample data once (4.10)."""

from __future__ import annotations

from collections.abc import Sequence
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel
from sqlalchemy import Engine

from app import auth
from app.crm.routes import get_today, register_error_handlers, router
from app.crm.rules import today_in
from app.db import make_engine, migrate
from app.settings import Settings, read_settings

# The Vite proxy forwards Host: localhost; the e2e health checks call 127.0.0.1 directly.
ALLOWED_HOSTS = ("localhost", "127.0.0.1")


class BrowserConfig(BaseModel):
    """What the browser needs to sign in. Both values are public by design (4.9)."""

    supabase_url: str
    publishable_key: str


def create_app(
    settings: Settings | None = None,
    engine: Engine | None = None,
    load_sample_data: bool = True,
    *,
    allowed_hosts: Sequence[str] = ALLOWED_HOSTS,
) -> FastAPI:
    """The app. Without settings or an engine, startup reads the environment and opens the local
    file, so importing this module needs neither."""

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app_settings = settings or read_settings()
        app.state.settings = app_settings
        app.state.sign_in_keys = auth.KeyClient(app_settings)
        app_engine = engine or make_engine()
        migrate(app_engine)
        if load_sample_data:
            from app.crm.seed import load_sample_data_once

            # Use the same "today" as the routes, so a test's fixed date applies here too.
            override = app.dependency_overrides.get(get_today)
            today = override() if override else today_in(app_settings.timezone)
            load_sample_data_once(app_engine, today, zone=app_settings.timezone)
        app.state.engine = app_engine
        yield
        app_engine.dispose()

    app = FastAPI(
        title="Accountable",
        lifespan=lifespan,
        # FastAPI's own documentation pages would need no sign-in (4.10).
        openapi_url=None,
        docs_url=None,
        redoc_url=None,
    )
    # Only requests addressed to this computer, or on Render to the app's own name (4.2). A web page that points its own domain name at
    # 127.0.0.1 (DNS rebinding) sends that name as the Host, and gets a 400.
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=list(allowed_hosts))

    @app.get("/api/health", response_class=PlainTextResponse)
    def health() -> str:
        return "ok"

    @app.get("/config.json", response_model=BrowserConfig)
    def config(request: Request) -> BrowserConfig:
        settings: Settings = request.app.state.settings
        return BrowserConfig(
            supabase_url=settings.supabase_url, publishable_key=settings.publishable_key
        )

    app.include_router(auth.router)
    app.include_router(router)
    register_error_handlers(app)
    return app


app = create_app()
