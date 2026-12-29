"""Organizations, contacts and deals: reads, writes, delete clean-up and the deal stage rules.

Each write runs in one transaction, which also saves the person making it (`write_as`). The stage
rules in `apply_stage_change` are shared by the deal form (PATCH) and the pipeline move.
"""

from __future__ import annotations

from collections.abc import Mapping
from datetime import date, timedelta
from typing import Any

from sqlalchemy import (
    Connection,
    Engine,
    Select,
    and_,
    case,
    delete,
    func,
    insert,
    or_,
    select,
    update,
)

from app.auth import Person
from app.crm import rules
from app.crm.people import columns_with_names, write_as
from app.crm.schemas import (
    ContactCreate,
    ContactUpdate,
    DealCreate,
    DealUpdate,
    OrganizationCreate,
    OrganizationUpdate,
)
from app.crm.tables import activities, contacts, deals, organizations, stage_changes
from app.db import inserted_id, utc_timestamp

NEW_DEAL_CLOSE_DAYS = 30


class NotFound(Exception):
    """A record does not exist. The routes answer 404."""


class FieldError(Exception):
    """A value is not valid for a reason only the database can tell, such as a missing link."""

    def __init__(self, field: str, message: str):
        super().__init__(message)
        self.field = field
        self.message = message


# Shared query pieces


def _text_sort(column):
    """Sort text without regard to case, with empty values last."""
    return [case((func.coalesce(column, "") == "", 1), else_=0), func.lower(column)]


def _stage_rank():
    return case(
        {stage: index for index, stage in enumerate(rules.STAGE_ORDER)}, value=deals.c.stage
    )


def _order(columns, order: str):
    if order == "desc":
        return [column.desc() for column in columns]
    return [column.asc() for column in columns]


def _sort_with_empty_last(column, order: str):
    """Empty values stay at the end whichever way the column is sorted."""
    empty_last, value = _text_sort(column)
    return [empty_last.asc(), value.desc() if order == "desc" else value.asc()]


def _require(conn: Connection, table, record_id: int, label: str) -> Mapping[str, Any]:
    row = conn.execute(select(table).where(table.c.id == record_id)).mappings().first()
    if row is None:
        raise NotFound(f"{label} not found.")
    return row


def _check_link(conn: Connection, table, record_id: int | None, field: str, label: str) -> None:
    if record_id is None:
        return
    found = conn.execute(select(table.c.id).where(table.c.id == record_id)).first()
    if found is None:
        raise FieldError(field, f"This {label} does not exist.")


def _required_fields_present(values: Mapping[str, Any], required: tuple[str, ...]) -> None:
    for field in required:
        if field in values and values[field] is None:
            message = "Enter a name." if field == "name" else "This field is required."
            raise FieldError(field, message)


def _empty_text(values: dict[str, Any], fields: tuple[str, ...]) -> None:
    for field in fields:
        if field in values and values[field] is None:
            values[field] = ""


# Organizations

_contacts_count = (
    select(func.count(contacts.c.id))
    .where(contacts.c.organization_id == organizations.c.id)
    .correlate(organizations)
    .scalar_subquery()
    .label("contacts_count")
)
_deals_count = (
    select(func.count(deals.c.id))
    .where(deals.c.organization_id == organizations.c.id)
    .correlate(organizations)
    .scalar_subquery()
    .label("deals_count")
)


def _organization_select() -> Select:
    return select(*columns_with_names(organizations), _contacts_count, _deals_count)


def list_organizations(
    engine: Engine, q: str = "", sort: str = "name", order: str = "asc"
) -> list[dict]:
    query = _organization_select()
    q = q.strip()
    if q:
        query = query.where(organizations.c.name.icontains(q, autoescape=True))
    if sort == "name":
        keys = _order([func.lower(organizations.c.name)], order)
    elif sort in ("industry", "website"):
        keys = _sort_with_empty_last(organizations.c[sort], order)
    elif sort == "contacts":
        keys = _order([_contacts_count], order)
    elif sort == "deals":
        keys = _order([_deals_count], order)
    else:
        raise ValueError(sort)
    query = query.order_by(*keys, func.lower(organizations.c.name), organizations.c.id)
    with engine.connect() as conn:
        return [dict(row) for row in conn.execute(query).mappings()]


def get_organization(engine: Engine, organization_id: int, today: date) -> dict:
    with engine.connect() as conn:
        row = (
            conn.execute(_organization_select().where(organizations.c.id == organization_id))
            .mappings()
            .first()
        )
        if row is None:
            raise NotFound("Organization not found.")
        result = dict(row)
        result["contacts"] = _contact_rows(
            conn,
            _contact_select()
            .where(contacts.c.organization_id == organization_id)
            .order_by(func.lower(contacts.c.name), contacts.c.id),
        )
        result["deals"] = _deal_rows(
            conn,
            _deal_select()
            .where(deals.c.organization_id == organization_id)
            .order_by(deals.c.close_date, func.lower(deals.c.name), deals.c.id),
            today,
        )
        return result


def create_organization(engine: Engine, person: Person, data: OrganizationCreate) -> int:
    now = utc_timestamp()
    with write_as(engine, person) as conn:
        return inserted_id(
            conn.execute(
                insert(organizations).values(
                    **data.model_dump(),
                    created_at=now,
                    updated_at=now,
                    created_by=person.id,
                    updated_by=person.id,
                )
            )
        )


def update_organization(
    engine: Engine, person: Person, organization_id: int, data: OrganizationUpdate
) -> None:
    values = data.model_dump(exclude_unset=True)
    _required_fields_present(values, ("name",))
    _empty_text(values, ("website", "industry", "notes"))
    with write_as(engine, person) as conn:
        _require(conn, organizations, organization_id, "Organization")
        if values:
            conn.execute(
                update(organizations)
                .where(organizations.c.id == organization_id)
                .values(**values, updated_at=utc_timestamp(), updated_by=person.id)
            )


def organization_delete_impact(engine: Engine, organization_id: int) -> dict:
    with engine.connect() as conn:
        _require(conn, organizations, organization_id, "Organization")
        return {
            "contacts": _count(conn, contacts, contacts.c.organization_id == organization_id),
            "deals": _count(conn, deals, deals.c.organization_id == organization_id),
        }


def delete_organization(engine: Engine, person: Person, organization_id: int) -> None:
    """Its contacts and deals stay, with no organization (R8). One transaction."""
    with write_as(engine, person) as conn:
        _require(conn, organizations, organization_id, "Organization")
        now = utc_timestamp()
        conn.execute(
            update(contacts)
            .where(contacts.c.organization_id == organization_id)
            .values(organization_id=None, updated_at=now, updated_by=person.id)
        )
        conn.execute(
            update(deals)
            .where(deals.c.organization_id == organization_id)
            .values(organization_id=None, updated_at=now, updated_by=person.id)
        )
        conn.execute(delete(organizations).where(organizations.c.id == organization_id))


def _count(conn: Connection, table, condition) -> int:
    return conn.execute(select(func.count()).select_from(table).where(condition)).scalar_one()


# Contacts


def _contact_select() -> Select:
    return select(
        *columns_with_names(contacts), organizations.c.name.label("organization_name")
    ).select_from(
        contacts.outerjoin(organizations, contacts.c.organization_id == organizations.c.id)
    )


def _contact_rows(conn: Connection, query: Select) -> list[dict]:
    return [dict(row) for row in conn.execute(query).mappings()]


def list_contacts(
    engine: Engine, q: str = "", status: str = "all", sort: str = "name", order: str = "asc"
) -> list[dict]:
    query = _contact_select()
    q = q.strip()
    if q:
        query = query.where(
            or_(
                contacts.c.name.icontains(q, autoescape=True),
                contacts.c.email.icontains(q, autoescape=True),
                organizations.c.name.icontains(q, autoescape=True),
            )
        )
    if status != "all":
        query = query.where(contacts.c.status == status)
    if sort == "name":
        keys = _order([func.lower(contacts.c.name)], order)
    elif sort == "organization":
        keys = _sort_with_empty_last(organizations.c.name, order)
    elif sort in ("job_title", "email", "phone"):
        keys = _sort_with_empty_last(contacts.c[sort], order)
    elif sort == "status":
        rank = case({"lead": 0, "qualified": 1, "customer": 2}, value=contacts.c.status)
        keys = _order([rank], order)
    else:
        raise ValueError(sort)
    query = query.order_by(*keys, func.lower(contacts.c.name), contacts.c.id)
    with engine.connect() as conn:
        return _contact_rows(conn, query)


def get_contact(engine: Engine, contact_id: int, today: date) -> dict:
    with engine.connect() as conn:
        row = conn.execute(_contact_select().where(contacts.c.id == contact_id)).mappings().first()
        if row is None:
            raise NotFound("Contact not found.")
        result = dict(row)
        result["organization"] = (
            {"id": row["organization_id"], "name": row["organization_name"]}
            if row["organization_id"] is not None
            else None
        )
        result["deals"] = _deal_rows(
            conn,
            _deal_select()
            .where(deals.c.contact_id == contact_id)
            .order_by(deals.c.close_date, func.lower(deals.c.name), deals.c.id),
            today,
        )
        return result


def create_contact(engine: Engine, person: Person, data: ContactCreate) -> int:
    now = utc_timestamp()
    with write_as(engine, person) as conn:
        _check_link(conn, organizations, data.organization_id, "organization_id", "organization")
        return inserted_id(
            conn.execute(
                insert(contacts).values(
                    **data.model_dump(),
                    created_at=now,
                    updated_at=now,
                    created_by=person.id,
                    updated_by=person.id,
                )
            )
        )


def update_contact(engine: Engine, person: Person, contact_id: int, data: ContactUpdate) -> None:
    values = data.model_dump(exclude_unset=True)
    _required_fields_present(values, ("name", "status"))
    _empty_text(values, ("email", "phone", "job_title"))
    with write_as(engine, person) as conn:
        _require(conn, contacts, contact_id, "Contact")
        if "organization_id" in values:
            _check_link(
                conn, organizations, values["organization_id"], "organization_id", "organization"
            )
        if values:
            conn.execute(
                update(contacts)
                .where(contacts.c.id == contact_id)
                .values(**values, updated_at=utc_timestamp(), updated_by=person.id)
            )


def contact_delete_impact(engine: Engine, contact_id: int) -> dict:
    with engine.connect() as conn:
        _require(conn, contacts, contact_id, "Contact")
        return {
            "activities": _count(conn, activities, activities.c.contact_id == contact_id),
            "deals": _count(conn, deals, deals.c.contact_id == contact_id),
        }


def delete_contact(engine: Engine, person: Person, contact_id: int) -> None:
    """Its activities are deleted. Its deals stay, with no main contact (R8). One transaction."""
    with write_as(engine, person) as conn:
        _require(conn, contacts, contact_id, "Contact")
        conn.execute(delete(activities).where(activities.c.contact_id == contact_id))
        conn.execute(
            update(deals)
            .where(deals.c.contact_id == contact_id)
            .values(contact_id=None, updated_at=utc_timestamp(), updated_by=person.id)
        )
        conn.execute(delete(contacts).where(contacts.c.id == contact_id))


# Deals

_deal_organizations = organizations.alias("deal_organizations")


def _deal_select() -> Select:
    return select(
        *columns_with_names(deals),
        _deal_organizations.c.name.label("organization_name"),
        contacts.c.name.label("contact_name"),
    ).select_from(
        deals.outerjoin(
            _deal_organizations, deals.c.organization_id == _deal_organizations.c.id
        ).outerjoin(contacts, deals.c.contact_id == contacts.c.id)
    )


def deal_row(row: Mapping[str, Any], today: date) -> dict:
    """A deal with its expected revenue and Late marker worked out (R6, R13)."""
    result = dict(row)
    result["expected_revenue_cents"] = rules.expected_revenue_cents(
        row["value_cents"], row["probability"]
    )
    late = rules.is_late(row["stage"], row["close_date"], today)
    result["is_late"] = late
    result["days_late"] = rules.days_late(row["close_date"], today) if late else 0
    return result


def _deal_rows(conn: Connection, query: Select, today: date) -> list[dict]:
    return [deal_row(row, today) for row in conn.execute(query).mappings()]


def deal_select() -> Select:
    """The deal query with organization and contact names, for the other domain modules."""
    return _deal_select()


def list_deals(
    engine: Engine,
    today: date,
    q: str = "",
    stage: str = "all",
    sort: str = "close_date",
    order: str = "asc",
) -> list[dict]:
    query = _deal_select()
    q = q.strip()
    if q:
        query = query.where(
            or_(
                deals.c.name.icontains(q, autoescape=True),
                _deal_organizations.c.name.icontains(q, autoescape=True),
            )
        )
    if stage != "all":
        query = query.where(deals.c.stage == stage)
    if sort == "name":
        keys = _order([func.lower(deals.c.name)], order)
    elif sort == "organization":
        keys = _sort_with_empty_last(_deal_organizations.c.name, order)
    elif sort == "contact":
        keys = _sort_with_empty_last(contacts.c.name, order)
    elif sort == "stage":
        keys = _order([_stage_rank()], order)
    elif sort == "value":
        keys = _order([deals.c.value_cents], order)
    elif sort == "probability":
        keys = _order([deals.c.probability], order)
    elif sort == "expected_revenue":
        keys = _order([deals.c.value_cents * deals.c.probability], order)
    elif sort == "close_date":
        keys = _order([deals.c.close_date], order)
    else:
        raise ValueError(sort)
    query = query.order_by(*keys, func.lower(deals.c.name), deals.c.id)
    with engine.connect() as conn:
        return _deal_rows(conn, query, today)


def get_deal(engine: Engine, deal_id: int, today: date) -> dict:
    with engine.connect() as conn:
        return deal_detail(conn, deal_id, today)


def deal_detail(conn: Connection, deal_id: int, today: date) -> dict:
    row = conn.execute(_deal_select().where(deals.c.id == deal_id)).mappings().first()
    if row is None:
        raise NotFound("Deal not found.")
    result = deal_row(row, today)
    result["organization"] = (
        {"id": row["organization_id"], "name": row["organization_name"]}
        if row["organization_id"] is not None
        else None
    )
    contact = None
    if row["contact_id"] is not None:
        status = conn.execute(
            select(contacts.c.status).where(contacts.c.id == row["contact_id"])
        ).scalar_one()
        contact = {"id": row["contact_id"], "name": row["contact_name"], "status": status}
    result["contact"] = contact
    return result


def bottom_position(conn: Connection, stage: str, exclude_deal_id: int | None = None) -> int:
    """The position at the bottom of a stage's column: the number of deals already in it."""
    condition = deals.c.stage == stage
    if exclude_deal_id is not None:
        condition = and_(condition, deals.c.id != exclude_deal_id)
    return _count(conn, deals, condition)


def insert_deal(conn: Connection, person: Person, data: DealCreate, today: date) -> int:
    """Add a deal at the bottom of its stage's column (R13, R14, R16, decision 15). No stage change entry.

    A deal added at Won or Lost follows R14 as a move there does: its close date is today unless the
    request sets one, and at Won its main contact becomes a customer.
    """
    _check_link(conn, organizations, data.organization_id, "organization_id", "organization")
    _check_link(conn, contacts, data.contact_id, "contact_id", "contact")
    now = utc_timestamp()
    probability = (
        data.probability if data.probability is not None else rules.usual_probability(data.stage)
    )
    default_close = (
        today if data.stage in ("won", "lost") else today + timedelta(days=NEW_DEAL_CLOSE_DAYS)
    )
    close_date = data.close_date or default_close
    if data.stage == "won":
        promote_to_customer(conn, person, data.contact_id, now)
    return inserted_id(
        conn.execute(
            insert(deals).values(
                name=data.name,
                organization_id=data.organization_id,
                contact_id=data.contact_id,
                stage=data.stage,
                value_cents=data.value_cents,
                probability=probability,
                close_date=close_date,
                position=bottom_position(conn, data.stage),
                created_at=now,
                updated_at=now,
                created_by=person.id,
                updated_by=person.id,
            )
        )
    )


def create_deal(engine: Engine, person: Person, data: DealCreate, today: date) -> int:
    with write_as(engine, person) as conn:
        return insert_deal(conn, person, data, today)


def apply_stage_change(
    conn: Connection,
    person: Person,
    deal: Mapping[str, Any],
    new_stage: str,
    today: date,
    *,
    requested_probability: int | None = None,
    requested_close_date: date | None = None,
) -> dict[str, Any]:
    """The stage rules of R12 to R14, for the deal form and the pipeline move alike.

    Called only when the stage really changes. Records the stage change entry and promotes the main
    contact on Won, then returns the deal values the caller must save (stage, probability and,
    for Won or Lost, the close date). The caller sets the position.
    """
    old_stage = deal["stage"]
    assert new_stage != old_stage
    now = utc_timestamp()
    values: dict[str, Any] = {
        "stage": new_stage,
        "probability": rules.probability_after_stage_change(requested_probability, new_stage),
    }
    if requested_close_date is not None:
        values["close_date"] = requested_close_date
    elif new_stage in ("won", "lost"):
        values["close_date"] = today
    conn.execute(
        insert(stage_changes).values(
            deal_id=deal["id"], from_stage=old_stage, to_stage=new_stage, changed_at=now
        )
    )
    if new_stage == "won":
        promote_to_customer(conn, person, deal["contact_id"], now)
    return values


def promote_to_customer(conn: Connection, person: Person, contact_id: int | None, now: str) -> None:
    """A won deal's main contact becomes a customer if it is a lead or qualified (R14)."""
    if contact_id is None:
        return
    conn.execute(
        update(contacts)
        .where(contacts.c.id == contact_id, contacts.c.status.in_(("lead", "qualified")))
        .values(status="customer", updated_at=now, updated_by=person.id)
    )


def renumber_column(conn: Connection, ordered_ids: list[int]) -> None:
    """Set positions from 0 with no gaps, in the order given (4.10).

    One UPDATE for the whole column, because the team's database is a trip across the network.
    """
    positions = rules.column_positions(ordered_ids)
    if positions:
        conn.execute(
            update(deals)
            .where(deals.c.id.in_(positions))
            .values(position=case(positions, value=deals.c.id))
        )


def column_ids(conn: Connection, stage: str, exclude_deal_id: int | None = None) -> list[int]:
    condition = deals.c.stage == stage
    if exclude_deal_id is not None:
        condition = and_(condition, deals.c.id != exclude_deal_id)
    return list(
        conn.execute(
            select(deals.c.id).where(condition).order_by(deals.c.position, deals.c.id)
        ).scalars()
    )


def update_deal(
    engine: Engine, person: Person, deal_id: int, data: DealUpdate, today: date
) -> None:
    """Change some fields. A stage change follows R12 to R14 and puts the card at the bottom (4.10)."""
    values = data.model_dump(exclude_unset=True)
    _required_fields_present(values, ("name", "stage", "value_cents", "close_date", "probability"))
    with write_as(engine, person) as conn:
        deal = _require(conn, deals, deal_id, "Deal")
        if "organization_id" in values:
            _check_link(
                conn, organizations, values["organization_id"], "organization_id", "organization"
            )
        if "contact_id" in values:
            _check_link(conn, contacts, values["contact_id"], "contact_id", "contact")
        new_stage = values.get("stage", deal["stage"])
        if new_stage != deal["stage"]:
            # The main contact to promote is the one the deal has after this save.
            deal_after = {**deal, "contact_id": values.get("contact_id", deal["contact_id"])}
            values.update(
                apply_stage_change(
                    conn,
                    person,
                    deal_after,
                    new_stage,
                    today,
                    requested_probability=values.get("probability"),
                    requested_close_date=values.get("close_date"),
                )
            )
            values["position"] = bottom_position(conn, new_stage, exclude_deal_id=deal_id)
            old_column = column_ids(conn, deal["stage"], exclude_deal_id=deal_id)
        else:
            values.pop("stage", None)
            old_column = None
            if new_stage == "won" and values.get("contact_id") not in (None, deal["contact_id"]):
                # A won deal's new main contact is a customer too (R14).
                promote_to_customer(conn, person, values["contact_id"], utc_timestamp())
        if values:
            conn.execute(
                update(deals)
                .where(deals.c.id == deal_id)
                .values(**values, updated_at=utc_timestamp(), updated_by=person.id)
            )
        if old_column is not None:
            renumber_column(conn, old_column)


def deal_delete_impact(engine: Engine, deal_id: int) -> dict:
    with engine.connect() as conn:
        _require(conn, deals, deal_id, "Deal")
        return {
            "activities": _count(conn, activities, activities.c.deal_id == deal_id),
            "stage_changes": _count(conn, stage_changes, stage_changes.c.deal_id == deal_id),
        }


def delete_deal(engine: Engine, person: Person, deal_id: int) -> None:
    """Its activities and its stage changes are deleted (R8). The column is renumbered. One transaction."""
    with write_as(engine, person) as conn:
        deal = _require(conn, deals, deal_id, "Deal")
        conn.execute(delete(activities).where(activities.c.deal_id == deal_id))
        conn.execute(delete(stage_changes).where(stage_changes.c.deal_id == deal_id))
        conn.execute(delete(deals).where(deals.c.id == deal_id))
        renumber_column(conn, column_ids(conn, deal["stage"]))
