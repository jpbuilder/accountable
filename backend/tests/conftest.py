"""Shared fixtures: a temporary database for each test, a fixed date and a test client."""

from __future__ import annotations

from datetime import date

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine

# A fixed "today" for every API test (4.10). A Monday in late November.
FIXED_TODAY = date(2026, 11, 23)


@pytest.fixture
def db_path(tmp_path, monkeypatch):
    """Each test gets its own folder and database file, so nothing is shared or locked."""
    path = tmp_path / "test.db"
    monkeypatch.setenv("ACCOUNTABLE_DB_PATH", str(path))
    return path


@pytest.fixture
def today():
    return FIXED_TODAY


def make_client(today: date, *, load_sample_data: bool = False) -> TestClient:
    from app.crm.routes import get_today
    from app.main import create_app

    app = create_app(load_sample_data=load_sample_data)
    app.dependency_overrides[get_today] = lambda: today
    # The API answers only requests addressed to localhost (main.ALLOWED_HOSTS).
    return TestClient(app, base_url="http://localhost")


def engine_of(client: TestClient) -> Engine:
    """The engine the app under test made at startup."""
    # TestClient types its app as any ASGI app. These clients always wrap the FastAPI app.
    app = client.app
    assert isinstance(app, FastAPI)
    return app.state.engine


@pytest.fixture
def client(db_path, today):
    """A client on an empty database: no sample data, today fixed."""
    with make_client(today) as test_client:
        yield test_client


@pytest.fixture
def engine(client):
    return engine_of(client)
