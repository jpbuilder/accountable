"""The database file, the engine and table creation.

The path is ACCOUNTABLE_DB_PATH when it is set, otherwise data/accountable.db at the repo root.
"""

from __future__ import annotations

import os
import threading
from collections.abc import Generator
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import URL, Connection, CursorResult, Engine, MetaData, create_engine

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_DB_PATH = REPO_ROOT / "data" / "accountable.db"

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
    return create_engine(url, connect_args={"check_same_thread": False, "timeout": 30})


_write_lock = threading.Lock()


@contextmanager
def write_transaction(engine: Engine) -> Generator[Connection]:
    """A write request's transaction, one at a time (spec 4.2).

    pysqlite starts SQLite's transaction only at the first INSERT, UPDATE or DELETE, so the reads
    before it, such as a column's order or a check that a contact exists, run outside it and can see
    another request's half-done work. Writes in this process therefore take turns, so each one reads
    and writes as a whole. The app runs as one process (4.2). Starting SQLite's transaction early
    with BEGIN IMMEDIATE would need raw SQL (decision 14).
    """
    with _write_lock, engine.begin() as conn:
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


def create_tables(engine: Engine) -> None:
    # Importing the tables module registers the CRM tables on the shared metadata.
    from app.crm import tables  # noqa: F401

    metadata.create_all(engine)


def utc_timestamp(moment: datetime | None = None) -> str:
    """A UTC timestamp as ISO 8601 text with a Z suffix, to the second. Text order is time order."""
    moment = moment or datetime.now(UTC)
    return moment.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_timestamp(value: str) -> datetime:
    return datetime.strptime(value, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=UTC)
