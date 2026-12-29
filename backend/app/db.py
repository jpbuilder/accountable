"""The engines, the migrations and the write transaction.

Development uses one SQLite file, and the built app uses the team's Postgres. The file's path is
ACCOUNTABLE_DB_PATH when it is set, otherwise data/accountable.db at the repo root.
"""

from __future__ import annotations

import os
import sqlite3
import threading
from collections.abc import Generator
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import (
    URL,
    Connection,
    CursorResult,
    Engine,
    MetaData,
    NullPool,
    create_engine,
    event,
    func,
    inspect,
    make_url,
    select,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_DB_PATH = REPO_ROOT / "data" / "accountable.db"

MIGRATIONS = Path(__file__).resolve().parent / "migrations"
FIRST_MIGRATION = "0001"
# What the first migration makes. A file from before the migrations has all of these already.
FIRST_TABLES = frozenset(
    {"organizations", "contacts", "deals", "activities", "stage_changes", "app_state"}
)

metadata = MetaData()


def database_path() -> Path:
    value = os.environ.get("ACCOUNTABLE_DB_PATH")
    path = Path(value) if value else DEFAULT_DB_PATH
    if not path.is_absolute():
        # Relative paths are read from the repo root, so every command finds the same file.
        path = (REPO_ROOT / path).resolve()
    return path


def make_engine(path: Path | None = None) -> Engine:
    path = path or database_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    # The links are foreign keys in the table definitions, but SQLite does not enforce them by
    # default. The domain modules check links and clean up on delete in code (spec 4.3, 4.10).
    # URL.create keeps characters such as ? and % in the path as part of the file name.
    url = URL.create("sqlite", database=str(path))
    engine = create_engine(url, connect_args={"check_same_thread": False, "timeout": 30})
    event.listen(engine, "connect", _replace_lower)
    return engine


def _replace_lower(connection: sqlite3.Connection, _record: object) -> None:
    """SQLite's own lower() changes only A to Z. Postgres's changes every letter (spec 4.10)."""
    connection.create_function("lower", 1, _lower, deterministic=True)


def _lower(value: str | None) -> str | None:
    if value is None or value.isascii():
        return value and value.lower()
    # A letter at a time, as Postgres does. Python lowers the Greek Σ differently at the end of a
    # word, so part of a word would not match the whole.
    return "".join(letter.lower() for letter in value)


def make_postgres_engine(url: str) -> Engine:
    """The team's database (spec 4.10). The connection is encrypted, whatever the address says."""
    address = make_url(url).set(drivername="postgresql+psycopg")
    # The two stronger choices also check who the server is, so an address that asks for one keeps it.
    sslmode = address.query.get("sslmode")
    if sslmode not in ("verify-ca", "verify-full"):
        sslmode = "require"
    return create_engine(
        address,
        # These win over the same names in the address.
        connect_args={"sslmode": sslmode, "connect_timeout": 10},
        # The database restarts, and drops connections left idle.
        pool_pre_ping=True,
        # Supabase's pooler allows 15 by default, and a deploy runs two copies of the app.
        pool_size=5,
        max_overflow=2,
        # Without this, an error in the log would show the values of the record being saved.
        hide_parameters=True,
    )


_write_lock = threading.Lock()
# Any number will do, as long as every copy of the app uses the same one.
POSTGRES_WRITE_LOCK = 20261123


@contextmanager
def write_transaction(engine: Engine) -> Generator[Connection]:
    """A write request's transaction, one at a time (spec 4.2).

    pysqlite starts SQLite's transaction only at the first INSERT, UPDATE or DELETE, so the reads
    before it, such as a column's order or a check that a contact exists, run outside it and can see
    another request's half-done work. Writes in this process therefore take turns, so each one reads
    and writes as a whole. Starting SQLite's transaction early with BEGIN IMMEDIATE would need raw
    SQL (decision 14). On Postgres, writes take turns across every running copy of the app.
    """
    with _write_lock, _transaction(engine) as conn:
        yield conn


@contextmanager
def _transaction(engine: Engine) -> Generator[Connection]:
    with engine.begin() as conn:
        if engine.dialect.name == "postgresql":
            # Render runs the old and new versions together during a deploy, and a lock in one
            # process can't hold back the other. Postgres lets go of this one with the transaction.
            conn.execute(select(func.pg_advisory_xact_lock(POSTGRES_WRITE_LOCK)))
        yield conn


def inserted_id(result: CursorResult) -> int:
    """The id of the one row an INSERT just added.

    SQLAlchemy types the key as optional because a bulk or textual insert has none. Every insert
    here adds one row through insert(table), so a missing key is a bug, not a user error.
    """
    key = result.inserted_primary_key
    if key is None:
        raise RuntimeError("The insert did not report the new row's id.")
    return key[0]


def migrate(engine: Engine) -> None:
    """Bring the database's tables up to date, keeping every record (spec 4.3).

    It all happens in one transaction, so a migration that fails leaves the database as it was.
    """
    # Imported here because it is slow to load, and a reset that is refused never needs it.
    from alembic import command
    from alembic.config import Config

    with _write_lock, _migration_connection(engine) as conn:
        config = Config(attributes={"connection": conn})
        # The config reads % as the start of a variable, so one in the path is doubled.
        config.set_main_option("script_location", str(MIGRATIONS).replace("%", "%%"))
        names = set(inspect(conn).get_table_names())
        if "alembic_version" not in names and names >= FIRST_TABLES:
            command.stamp(config, FIRST_MIGRATION)
        command.upgrade(config, "head")


@contextmanager
def _migration_connection(engine: Engine) -> Generator[Connection]:
    """A connection in a transaction that also covers changes to tables.

    By default, pysqlite starts no transaction for CREATE and ALTER, so each would be saved at once.
    With autocommit off, it does. The app's own connections keep the default, so SQLite gets an
    engine of its own here.
    """
    if engine.dialect.name != "sqlite":
        with _transaction(engine) as conn:
            yield conn
        return
    own_engine = create_engine(
        engine.url, connect_args={"autocommit": False, "timeout": 30}, poolclass=NullPool
    )
    with own_engine.begin() as conn:
        yield conn


def utc_timestamp(moment: datetime | None = None) -> str:
    """A UTC timestamp as ISO 8601 text with a Z suffix, to the second. Text order is time order."""
    moment = moment or datetime.now(UTC)
    return moment.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_timestamp(value: str) -> datetime:
    return datetime.strptime(value, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=UTC)
