"""The data model in spec 4.3: tables, indexes and constraints, on a temporary database."""

from datetime import date
from unittest.mock import Mock

import pytest
from sqlalchemy import CursorResult, insert, inspect
from sqlalchemy.exc import IntegrityError, StatementError

from app.crm.tables import activities, contacts, deals, organizations
from app.db import inserted_id, make_engine, migrate
from tests.conftest import make_client

NOW = "2026-11-23T09:00:00Z"


@pytest.fixture
def fresh_engine(migrated_copy):
    engine = make_engine(migrated_copy)
    yield engine
    engine.dispose()


def _table_names(engine):
    """Every table but the one Alembic keeps for itself, which test_migrations.py checks."""
    return [name for name in inspect(engine).get_table_names() if name != "alembic_version"]


def test_startup_creates_the_seven_tables(fresh_engine):
    names = set(_table_names(fresh_engine))
    assert names == {
        "organizations",
        "contacts",
        "deals",
        "activities",
        "stage_changes",
        "people",
        "app_state",
    }


def test_creating_tables_twice_is_harmless(fresh_engine):
    migrate(fresh_engine)
    assert len(_table_names(fresh_engine)) == 7


@pytest.fixture
def client_on_a_new_file(db_path, today):
    """The app with no file to start from, unlike the shared client, which gets a migrated one."""
    assert not db_path.exists()
    with make_client(today) as client:
        yield client


def test_the_app_creates_tables_on_a_new_database(client_on_a_new_file, db_path):
    assert db_path.exists()
    names = set(inspect(client_on_a_new_file.app.state.engine).get_table_names())
    assert "deals" in names and "app_state" in names


def _index_columns(engine, table):
    return {tuple(index["column_names"]) for index in inspect(engine).get_indexes(table)}


def test_indexes(fresh_engine):
    assert ("stage", "position") in _index_columns(fresh_engine, "deals")
    assert ("close_date",) in _index_columns(fresh_engine, "deals")
    assert ("contact_id",) in _index_columns(fresh_engine, "activities")
    assert ("deal_id",) in _index_columns(fresh_engine, "activities")
    assert ("follow_up_date",) in _index_columns(fresh_engine, "activities")
    assert ("deal_id",) in _index_columns(fresh_engine, "stage_changes")


def test_links_are_declared_as_foreign_keys_with_no_cascade(fresh_engine):
    keys = inspect(fresh_engine).get_foreign_keys("deals")
    assert {key["referred_table"] for key in keys} == {"organizations", "contacts"}
    for key in keys:
        assert not key.get("options", {}).get("ondelete")


def _org_contact_deal(conn):
    org_id = conn.execute(
        insert(organizations).values(name="Org", created_at=NOW, updated_at=NOW)
    ).inserted_primary_key[0]
    contact_id = conn.execute(
        insert(contacts).values(name="Person", created_at=NOW, updated_at=NOW)
    ).inserted_primary_key[0]
    deal_id = conn.execute(
        insert(deals).values(
            name="Deal",
            stage="new",
            value_cents=100,
            probability=10,
            close_date=date(2026, 12, 1),
            position=0,
            created_at=NOW,
            updated_at=NOW,
        )
    ).inserted_primary_key[0]
    return org_id, contact_id, deal_id


def _activity(**links):
    return insert(activities).values(
        type="note",
        description="Hello",
        occurred_at=NOW,
        is_done=False,
        created_at=NOW,
        updated_at=NOW,
        **links,
    )


def test_an_activity_needs_exactly_one_of_contact_or_deal(fresh_engine):
    with fresh_engine.begin() as conn:
        _, contact_id, deal_id = _org_contact_deal(conn)
        conn.execute(_activity(contact_id=contact_id))
        conn.execute(_activity(deal_id=deal_id))

    with pytest.raises(IntegrityError), fresh_engine.begin() as conn:
        conn.execute(_activity(contact_id=contact_id, deal_id=deal_id))

    with pytest.raises(IntegrityError), fresh_engine.begin() as conn:
        conn.execute(_activity())


def test_stage_must_be_a_listed_value(fresh_engine):
    with pytest.raises(StatementError), fresh_engine.begin() as conn:
        conn.execute(
            insert(deals).values(
                name="Deal",
                stage="maybe",
                value_cents=100,
                probability=10,
                close_date=date(2026, 12, 1),
                position=0,
                created_at=NOW,
                updated_at=NOW,
            )
        )


def test_probability_and_value_ranges_are_checked(fresh_engine):
    base = {
        "name": "Deal",
        "stage": "new",
        "close_date": date(2026, 12, 1),
        "position": 0,
        "created_at": NOW,
        "updated_at": NOW,
    }
    with pytest.raises(IntegrityError), fresh_engine.begin() as conn:
        conn.execute(insert(deals).values(**base, value_cents=100, probability=101))
    with pytest.raises(IntegrityError), fresh_engine.begin() as conn:
        conn.execute(insert(deals).values(**base, value_cents=-1, probability=10))


def test_inserted_id_is_the_new_rows_id(fresh_engine):
    with fresh_engine.begin() as conn:
        first = inserted_id(
            conn.execute(insert(organizations).values(name="One", created_at=NOW, updated_at=NOW))
        )
        second = inserted_id(
            conn.execute(insert(organizations).values(name="Two", created_at=NOW, updated_at=NOW))
        )
    assert (first, second) == (1, 2)


def test_inserted_id_refuses_a_result_without_a_key():
    # A single-row insert(table) always reports its key, so a missing one is a bug and must not
    # pass silently as a missing id.
    result = Mock(spec=CursorResult, inserted_primary_key=None)
    with pytest.raises(RuntimeError, match="did not report the new row's id"):
        inserted_id(result)
