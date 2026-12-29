"""What is written for Postgres (spec 4.2, 4.3, decision 31). No server is needed or reached."""

import importlib
import socket
from contextlib import contextmanager
from io import StringIO
from unittest.mock import MagicMock

import psycopg
import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import QueuePool, event
from sqlalchemy.dialects.postgresql.psycopg import PGDialect_psycopg
from sqlalchemy.schema import CreateTable

from app import db
from app.crm import records, seed
from app.crm.schemas import (
    MAX_ID,
    MAX_VALUE_CENTS,
    ActivityCreate,
    ActivityUpdate,
    ContactCreate,
    ContactUpdate,
    DealCreate,
    DealUpdate,
    OrganizationCreate,
    OrganizationUpdate,
)
from app.crm.search import search
from app.crm.tables import deals
from app.db import make_postgres_engine, write_transaction
from tests.conftest import FIXED_TODAY
from tests.helpers import errors_by_field, make_activity, make_contact, make_deal, make_org

URL = "postgresql://postgres.team:hunter2@pooler.example.com:5432/postgres"
LOCK = "SELECT pg_advisory_xact_lock("


class RecordingConnection:
    """Stands in for a Postgres connection. Keeps the SQL of each statement, as psycopg gets it."""

    def __init__(self):
        self.dialect = PGDialect_psycopg()
        self.statements: list[str] = []
        self.values: list[dict] = []

    def execute(self, statement, rows=None):
        compiled = statement.compile(
            dialect=self.dialect, compile_kwargs={"render_postcompile": True}
        )
        self.statements.append(" ".join(str(compiled).split()))
        self.values.append(dict(compiled.params))
        result = MagicMock()
        result.first.return_value = None
        return result


class RecordingEngine:
    def __init__(self):
        self.dialect = PGDialect_psycopg()
        self.conn = RecordingConnection()

    @contextmanager
    def begin(self):
        yield self.conn

    connect = begin


@pytest.fixture
def postgres():
    return RecordingEngine()


# The connection


def _connection_options(url):
    """What psycopg would be given to connect with."""
    given = {}
    engine = make_postgres_engine(url)

    @event.listens_for(engine, "do_connect")
    def stop(_dialect, _record, _args, options):
        given.update(options)
        raise ConnectionAbortedError

    with pytest.raises(ConnectionAbortedError):
        engine.connect()
    return given


@pytest.mark.parametrize(
    ("asked", "used"),
    [
        ("", "require"),
        ("?sslmode=disable", "require"),
        ("?sslmode=prefer", "require"),
        ("?sslmode=require&sslmode=disable", "require"),
        # These also check who the server is, so they are kept.
        ("?sslmode=verify-ca", "verify-ca"),
        ("?sslmode=verify-full", "verify-full"),
    ],
)
def test_the_connection_is_always_encrypted(asked, used):
    assert _connection_options(URL + asked)["sslmode"] == used


@pytest.mark.parametrize("scheme", ["postgres", "postgresql"])
def test_both_spellings_of_the_address_use_psycopg(scheme):
    engine = make_postgres_engine(URL.replace("postgresql", scheme))
    assert (engine.dialect.name, engine.driver) == ("postgresql", "psycopg")
    assert engine.url.host == "pooler.example.com"


def test_the_password_is_not_shown():
    assert "hunter2" not in repr(make_postgres_engine(URL))


def test_connections_are_tested_before_use_and_few():
    pool = make_postgres_engine(URL).pool
    assert isinstance(pool, QueuePool)
    assert pool._pre_ping is True
    # Two copies of the app, during a deploy, stay within the pooler's 15.
    assert 2 * (pool.size() + pool._max_overflow) <= 15


def test_no_test_can_reach_a_real_server(outside_connections):
    for attempt in (
        lambda: make_postgres_engine(URL).connect(),
        lambda: psycopg.connect(URL),
        lambda: socket.create_connection(("example.com", 443)),
        lambda: socket.create_connection(("192.0.2.1", 443)),
    ):
        with pytest.raises(OSError, match="tried to reach"):
            attempt()
    assert len(outside_connections) == 4
    outside_connections.clear()


# The tables


def _migration_sql():
    """The SQL of every migration in turn, for Postgres."""
    out = StringIO()
    context = MigrationContext.configure(
        dialect_name="postgresql", opts={"as_sql": True, "output_buffer": out}
    )
    with Operations.context(context):
        for path in sorted((db.MIGRATIONS / "versions").glob("[0-9]*.py")):
            importlib.import_module(f"app.migrations.versions.{path.stem}").upgrade()
    return " ".join(out.getvalue().split())


def test_a_deal_value_is_64_bits():
    assert MAX_VALUE_CENTS > 2**31
    assert "value_cents BIGINT" in str(CreateTable(deals).compile(dialect=PGDialect_psycopg()))
    assert "ALTER TABLE deals ALTER COLUMN value_cents TYPE BIGINT" in _migration_sql()


def test_ids_are_counted_by_postgres_and_no_request_can_name_a_larger_one():
    sql = _migration_sql()
    assert sql.count("id SERIAL NOT NULL") == 5
    assert MAX_ID == 2**31 - 1


# Writes


def test_a_write_takes_the_lock_first(postgres):
    with write_transaction(postgres) as conn:
        records.renumber_column(conn, [3])
    assert postgres.conn.statements[0].startswith(LOCK)
    assert list(postgres.conn.values[0].values()) == [db.POSTGRES_WRITE_LOCK]
    assert len(postgres.conn.statements) == 2


def test_a_migration_takes_the_same_lock_first(postgres):
    with db._migration_connection(postgres) as conn:
        assert conn is postgres.conn
    assert len(postgres.conn.statements) == 1
    assert postgres.conn.statements[0].startswith(LOCK)
    assert list(postgres.conn.values[0].values()) == [db.POSTGRES_WRITE_LOCK]


def test_loading_the_sample_data_takes_the_lock_then_looks_for_the_flag(postgres):
    assert seed.load_sample_data_once(postgres, FIXED_TODAY) is True
    lock, flag, *_ = postgres.conn.statements
    assert lock.startswith(LOCK)
    assert flag.startswith("SELECT app_state.value")


def test_each_id_counter_moves_past_the_sample_data(postgres):
    seed.load_sample_data_once(postgres, FIXED_TODAY)
    counters = [
        (index, statement)
        for index, statement in enumerate(postgres.conn.statements)
        if "setval" in statement
    ]
    moved = []
    for index, statement in counters:
        assert "setval(pg_get_serial_sequence(" in statement
        table = statement.rpartition(" FROM ")[2]
        assert f"max({table}.id)" in statement
        assert set(postgres.conn.values[index].values()) == {table, "id"}
        # After the table's own rows went in.
        assert postgres.conn.statements[index - 1].startswith(f"INSERT INTO {table} ")
        moved.append(table)
    assert moved == ["organizations", "contacts", "deals", "stage_changes", "activities"]


def test_a_column_is_renumbered_in_one_update(postgres):
    records.renumber_column(postgres.conn, [7, 3, 9])
    (statement,) = postgres.conn.statements
    assert statement.startswith("UPDATE deals SET position=CASE deals.id WHEN")
    assert "WHERE deals.id IN (" in statement


def test_an_empty_column_needs_no_update(postgres):
    records.renumber_column(postgres.conn, [])
    assert postgres.conn.statements == []


# Search


def test_a_search_is_one_query_for_each_kind_with_the_text_as_a_value(postgres):
    search(postgres, "50%_/É")
    assert len(postgres.conn.statements) == 3
    for table, statement, values in zip(
        ("organizations", "contacts", "deals"),
        postgres.conn.statements,
        postgres.conn.values,
        strict=True,
    ):
        # ILIKE, because Postgres's LIKE minds the case.
        assert f"WHERE ({table}.name ILIKE '%%' || " in statement
        assert statement.count("ESCAPE '/'") == 2
        assert "LIMIT" in statement
        assert "É" not in statement
        assert [v for v in values.values() if isinstance(v, str)] == ["50/%/_//É"] * 2


# Text. Postgres can't hold a null character and SQLite can, so both refuse it.

HIDDEN = "This text has a hidden character that can't be used. Type it again."
TEXT_FIELDS = [
    ("organizations", "name"),
    ("organizations", "website"),
    ("organizations", "industry"),
    ("organizations", "notes"),
    ("contacts", "name"),
    ("contacts", "email"),
    ("contacts", "phone"),
    ("contacts", "job_title"),
    ("deals", "name"),
    ("activities", "description"),
]


@pytest.mark.parametrize(("kind", "field"), TEXT_FIELDS)
def test_a_null_character_is_refused_in_every_text_field(client, kind, field):
    contact = make_contact(client)
    body, record = {
        "organizations": lambda: ({"name": "New"}, make_org(client)),
        "contacts": lambda: ({"name": "New"}, contact),
        "deals": lambda: ({"name": "New", "stage": "new", "value_cents": 1}, make_deal(client)),
        "activities": lambda: (
            {"type": "note", "description": "New", "contact_id": contact["id"]},
            make_activity(client, contact_id=contact["id"]),
        ),
    }[kind]()
    # At the end too, where trimming spaces must not hide it.
    for text in ("a\0b@example.com", "a@example.com\0"):
        created = client.post(f"/api/{kind}", json={**body, field: text})
        assert errors_by_field(created) == {field: HIDDEN}
        changed = client.patch(f"/api/{kind}/{record['id']}", json={field: text})
        assert errors_by_field(changed) == {field: HIDDEN}


def test_every_text_field_a_request_can_set_is_listed_above():
    bodies = {
        "organizations": (OrganizationCreate, OrganizationUpdate),
        "contacts": (ContactCreate, ContactUpdate),
        "deals": (DealCreate, DealUpdate),
        "activities": (ActivityCreate, ActivityUpdate),
    }
    # A choice from a list, a date and a number each refuse the text themselves.
    other = {"status", "stage", "type", "close_date", "follow_up_date", "occurred_at", "is_done"}
    other |= {"value_cents", "probability", "organization_id", "contact_id", "deal_id"}
    found = {
        (kind, field)
        for kind, models in bodies.items()
        for model in models
        for field in model.model_fields
        if field not in other
    }
    assert found == set(TEXT_FIELDS)


@pytest.mark.parametrize("kind", ["organizations", "contacts", "deals"])
def test_a_null_character_is_refused_in_a_search(client, kind):
    response = client.get(f"/api/{kind}", params={"q": "a\0b"})
    assert errors_by_field(response) == {"q": HIDDEN}
    assert client.get(f"/api/{kind}", params={"q": "a\tb"}).json() == []
