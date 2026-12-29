"""Activities, timelines and stage change entries (R9, R11, R12)."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from sqlalchemy import Connection, Engine, delete, insert, select, update

from app.auth import Person
from app.crm import rules
from app.crm.people import columns_with_names, write_as
from app.crm.records import FieldError, NotFound
from app.crm.rules import TimelineKey
from app.crm.schemas import ActivityCreate, ActivityUpdate
from app.crm.tables import activities, contacts, deals, stage_changes
from app.db import inserted_id, utc_timestamp


def _activity(row: Mapping[str, Any]) -> dict:
    return {
        "id": row["id"],
        "type": row["type"],
        "contact_id": row["contact_id"],
        "deal_id": row["deal_id"],
        "description": row["description"],
        "occurred_at": row["occurred_at"],
        "follow_up_date": row["follow_up_date"],
        "is_done": bool(row["is_done"]),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
        "created_by": row["created_by"],
        "updated_by": row["updated_by"],
    }


def _get(conn: Connection, activity_id: int) -> dict:
    query = select(*columns_with_names(activities)).where(activities.c.id == activity_id)
    row = conn.execute(query).mappings().first()
    if row is None:
        raise NotFound("Activity not found.")
    return _activity(row)


def create_activity(engine: Engine, person: Person, data: ActivityCreate) -> dict:
    """Log an activity on one contact or one deal, never both (R9)."""
    if (data.contact_id is None) == (data.deal_id is None):
        raise FieldError("contact_id", "Choose a contact or a deal, not both.")
    with write_as(engine, person) as conn:
        if data.contact_id is not None:
            if (
                conn.execute(select(contacts.c.id).where(contacts.c.id == data.contact_id)).first()
                is None
            ):
                raise FieldError("contact_id", "This contact does not exist.")
        elif conn.execute(select(deals.c.id).where(deals.c.id == data.deal_id)).first() is None:
            raise FieldError("deal_id", "This deal does not exist.")
        now = utc_timestamp()
        activity_id = inserted_id(
            conn.execute(
                insert(activities).values(
                    type=data.type,
                    contact_id=data.contact_id,
                    deal_id=data.deal_id,
                    description=data.description,
                    occurred_at=utc_timestamp(data.occurred_at) if data.occurred_at else now,
                    follow_up_date=data.follow_up_date,
                    # Done only means something for a follow-up.
                    is_done=data.is_done if data.follow_up_date is not None else False,
                    created_at=now,
                    updated_at=now,
                    created_by=person.id,
                    updated_by=person.id,
                )
            )
        )
        return _get(conn, activity_id)


def update_activity(engine: Engine, person: Person, activity_id: int, data: ActivityUpdate) -> dict:
    """Edit an activity, or mark it done. The record it belongs to does not change."""
    values = data.model_dump(exclude_unset=True)
    for field in ("type", "description", "occurred_at", "is_done"):
        if field in values and values[field] is None:
            message = (
                "Enter a description." if field == "description" else "This field is required."
            )
            raise FieldError(field, message)
    if "occurred_at" in values:
        values["occurred_at"] = utc_timestamp(values["occurred_at"])
    with write_as(engine, person) as conn:
        current = _get(conn, activity_id)
        follow_up_date = values.get("follow_up_date", current["follow_up_date"])
        if follow_up_date is None:
            values["is_done"] = False
        if values:
            conn.execute(
                update(activities)
                .where(activities.c.id == activity_id)
                .values(**values, updated_at=utc_timestamp(), updated_by=person.id)
            )
        return _get(conn, activity_id)


def delete_activity(engine: Engine, person: Person, activity_id: int) -> None:
    with write_as(engine, person) as conn:
        _get(conn, activity_id)
        conn.execute(delete(activities).where(activities.c.id == activity_id))


# Timelines


def _activity_entries(conn: Connection, condition, limit: int | None = None) -> list[dict]:
    query = (
        select(
            *columns_with_names(activities),
            contacts.c.name.label("contact_name"),
            deals.c.name.label("deal_name"),
        )
        .select_from(
            activities.outerjoin(contacts, activities.c.contact_id == contacts.c.id).outerjoin(
                deals, activities.c.deal_id == deals.c.id
            )
        )
        .where(condition)
        .order_by(activities.c.occurred_at.desc(), activities.c.id.desc())
    )
    if limit is not None:
        query = query.limit(limit)
    entries = []
    for row in conn.execute(query).mappings():
        on_contact = row["contact_id"] is not None
        entries.append(
            {
                "kind": "activity",
                "id": row["id"],
                "at": row["occurred_at"],
                "record_type": "contact" if on_contact else "deal",
                "record_id": row["contact_id"] if on_contact else row["deal_id"],
                "record_name": row["contact_name"] if on_contact else row["deal_name"],
                "activity": _activity(row),
                "from_stage": None,
                "to_stage": None,
            }
        )
    return entries


def _stage_change_entries(conn: Connection, condition, limit: int | None = None) -> list[dict]:
    query = (
        select(stage_changes, deals.c.name.label("deal_name"))
        .select_from(stage_changes.join(deals, stage_changes.c.deal_id == deals.c.id))
        .where(condition)
        .order_by(stage_changes.c.changed_at.desc(), stage_changes.c.id.desc())
    )
    if limit is not None:
        query = query.limit(limit)
    return [
        {
            "kind": "stage_change",
            "id": row["id"],
            "at": row["changed_at"],
            "record_type": "deal",
            "record_id": row["deal_id"],
            "record_name": row["deal_name"],
            "activity": None,
            "from_stage": row["from_stage"],
            "to_stage": row["to_stage"],
        }
        for row in conn.execute(query).mappings()
    ]


def _ordered(entries: list[dict]) -> list[dict]:
    return rules.timeline_order(entries, key=lambda e: TimelineKey(e["at"], e["kind"], e["id"]))


def contact_timeline(engine: Engine, contact_id: int) -> list[dict]:
    """The contact's own activities and the stage changes on its deals, newest first (R11, decision 3)."""
    with engine.connect() as conn:
        if conn.execute(select(contacts.c.id).where(contacts.c.id == contact_id)).first() is None:
            raise NotFound("Contact not found.")
        entries = _activity_entries(conn, activities.c.contact_id == contact_id)
        entries += _stage_change_entries(conn, deals.c.contact_id == contact_id)
        return _ordered(entries)


def deal_timeline(engine: Engine, deal_id: int) -> list[dict]:
    """The deal's activities and its stage changes, newest first (R11)."""
    with engine.connect() as conn:
        if conn.execute(select(deals.c.id).where(deals.c.id == deal_id)).first() is None:
            raise NotFound("Deal not found.")
        entries = _activity_entries(conn, activities.c.deal_id == deal_id)
        entries += _stage_change_entries(conn, stage_changes.c.deal_id == deal_id)
        return _ordered(entries)


def recent_entries(conn: Connection, limit: int = 10) -> list[dict]:
    """The newest activities and stage changes across all records (R11, R17)."""
    entries = _activity_entries(conn, activities.c.id.is_not(None), limit=limit)
    entries += _stage_change_entries(conn, stage_changes.c.id.is_not(None), limit=limit)
    return _ordered(entries)[:limit]
