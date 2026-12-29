"""People, and who added and last changed each record (R27, R28)."""

from __future__ import annotations

from collections.abc import Generator
from contextlib import contextmanager
from typing import TYPE_CHECKING

from sqlalchemy import ColumnElement, Connection, Engine, Table, insert, select, update

from app.crm.rules import person_name
from app.crm.tables import people
from app.db import write_transaction

if TYPE_CHECKING:
    # The seed command uses this module, and has no need to load the web framework.
    from app.auth import Person

# Who added the sample data. Its id can't be a real person's: those are UUIDs.
SAMPLE_DATA_PERSON = {"id": "sample-data", "email": "", "name": "Sample data"}


@contextmanager
def write_as(engine: Engine, person: Person) -> Generator[Connection]:
    """A write request's transaction, which also saves who is making it.

    Every write a person makes goes through here, so created_by and updated_by always have a name.
    """
    with write_transaction(engine) as conn:
        _save_person(conn, person)
        yield conn


def _save_person(conn: Connection, person: Person) -> None:
    values = {"email": person.email, "name": person_name(person.email)}
    # Writes take turns, so nobody else can add the same row between these two.
    saved = conn.execute(update(people).where(people.c.id == person.id).values(**values))
    if saved.rowcount == 0:
        conn.execute(insert(people).values(id=person.id, **values))


def columns_with_names(table: Table) -> list[ColumnElement]:
    """A table's columns to read, with created_by and updated_by as names in place of ids."""
    return [
        _name_of(column) if column.name in ("created_by", "updated_by") else column
        for column in table.c
    ]


def _name_of(column: ColumnElement) -> ColumnElement:
    return (
        select(people.c.name)
        .where(people.c.id == column)
        .correlate_except(people)
        .scalar_subquery()
        .label(column.name)
    )
