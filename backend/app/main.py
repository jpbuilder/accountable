"""The FastAPI app. Startup creates any missing tables, then loads the sample data once (4.10)."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import PlainTextResponse

from app.crm.routes import get_today, register_error_handlers, router
from app.db import create_tables, make_engine

# The Vite proxy forwards Host: localhost; the e2e health checks call 127.0.0.1 directly.
ALLOWED_HOSTS = ("localhost", "127.0.0.1")


def create_app(*, load_sample_data: bool = True) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        engine = make_engine()
        create_tables(engine)
        if load_sample_data:
            from app.crm.seed import load_sample_data_once

            # Use the same "today" as the routes, so a test's fixed date applies here too.
            today = app.dependency_overrides.get(get_today, get_today)()
            load_sample_data_once(engine, today)
        app.state.engine = engine
        yield
        engine.dispose()

    app = FastAPI(title="Accountable", lifespan=lifespan)
    # Only requests addressed to this computer (4.2). A web page that points its own domain name at
    # 127.0.0.1 (DNS rebinding) sends that name as the Host, and gets a 400.
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=list(ALLOWED_HOSTS))

    @app.get("/api/health", response_class=PlainTextResponse)
    def health() -> str:
        return "ok"

    app.include_router(router)
    register_error_handlers(app)
    return app


app = create_app()
