"""Shared fixtures: a temporary database for each test, a fixed date and signed-in clients.

No test can reach another computer, and none uses the settings of whoever runs it.
"""

from __future__ import annotations

import shutil
import socket
from datetime import date

import psycopg
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine

from app.auth import Person
from app.db import make_engine, migrate
from tests.tokens import JANE, SAM, make_settings, sign_token

# A fixed "today" for every API test (4.10). A Monday in late November.
FIXED_TODAY = date(2026, 11, 23)


THIS_COMPUTER = ("127.0.0.1", "::1", "localhost")


class OutsideConnection(OSError):
    """A test tried to reach another computer."""


@pytest.fixture(autouse=True)
def outside_connections(monkeypatch):
    """Refuse every connection to another computer, and fail the test that tried one.

    The check at the end matters because the app may handle the refusal, such as with a 503.
    """
    tried: list[object] = []
    real_connect, real_lookup = socket.socket.connect, socket.getaddrinfo

    def refuse(host: object):
        tried.append(host)
        raise OutsideConnection(f"A test tried to reach {host}.")

    def connect(self, address):
        if self.family in (socket.AF_INET, socket.AF_INET6) and address[0] not in THIS_COMPUTER:
            refuse(address[0])
        return real_connect(self, address)

    def lookup(host, *args, **kwargs):
        if host not in THIS_COMPUTER:
            refuse(host)
        return real_lookup(host, *args, **kwargs)

    monkeypatch.setattr(socket.socket, "connect", connect)
    monkeypatch.setattr(socket, "getaddrinfo", lookup)
    # Postgres's own library doesn't go through Python's sockets. No test has a server to reach.
    monkeypatch.setattr(psycopg, "connect", lambda *args, **kwargs: refuse("a Postgres server"))
    yield tried
    assert tried == [], "This test tried to reach another computer."


@pytest.fixture(autouse=True)
def own_settings(monkeypatch):
    """The settings of whoever runs the tests are cleared, and the time zone is always the same."""
    for name in ("SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "DATABASE_URL"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("ACCOUNTABLE_TIMEZONE", "America/New_York")


@pytest.fixture
def db_path(tmp_path, monkeypatch):
    """Each test gets its own folder and database file, so nothing is shared or locked."""
    path = tmp_path / "test.db"
    monkeypatch.setenv("ACCOUNTABLE_DB_PATH", str(path))
    return path


@pytest.fixture(scope="session")
def migrated_file(tmp_path_factory):
    """An empty database with every migration, made once. Tests copy it and never open it."""
    path = tmp_path_factory.mktemp("migrated") / "migrated.db"
    engine = make_engine(path)
    migrate(engine)
    engine.dispose()
    return path


@pytest.fixture
def migrated_copy(migrated_file, db_path):
    """A migrated, empty database at db_path, for a test that doesn't test the migrating."""
    shutil.copyfile(migrated_file, db_path)
    return db_path


@pytest.fixture
def today():
    return FIXED_TODAY


def client_for(app: FastAPI, person: Person | None) -> TestClient:
    """A client signed in as this person, or signed out when there is none."""
    headers = {"Authorization": f"Bearer {sign_token(person)}"} if person else {}
    # The API answers only requests addressed to localhost (main.ALLOWED_HOSTS).
    return TestClient(app, base_url="http://localhost", headers=headers)


def make_client(today: date, *, load_sample_data: bool = False) -> TestClient:
    """A new app on the database at db_path, and Jane's client for it."""
    from app.crm.routes import get_today
    from app.main import create_app

    app = create_app(settings=make_settings(), load_sample_data=load_sample_data)
    app.dependency_overrides[get_today] = lambda: today
    return client_for(app, JANE)


def app_of(client: TestClient) -> FastAPI:
    # TestClient types its app as any ASGI app. These clients always wrap the FastAPI app.
    app = client.app
    assert isinstance(app, FastAPI)
    return app


def engine_of(client: TestClient) -> Engine:
    """The engine the app under test made at startup."""
    return app_of(client).state.engine


@pytest.fixture
def client(migrated_copy, today):
    """Jane's client on an empty database: no sample data, today fixed."""
    with make_client(today) as test_client:
        yield test_client


@pytest.fixture
def sam_client(client):
    """A second person, on the same app as `client`."""
    return client_for(app_of(client), SAM)


@pytest.fixture
def signed_out_client(client):
    """Nobody signed in, on the same app as `client`."""
    return client_for(app_of(client), None)


@pytest.fixture
def engine(client):
    return engine_of(client)
