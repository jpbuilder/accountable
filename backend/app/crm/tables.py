"""The seven CRM tables (spec 4.3), in SQLAlchemy Core.

Money is whole cents. Timestamps are UTC, stored as ISO 8601 text with a Z suffix, so they sort
correctly as text. Close dates and follow-up dates are calendar dates.

The links are foreign keys with no cascade rules. Clean-up on delete is done in code (R8, 4.10).

sqlite_autoincrement stops SQLite using a deleted record's id again, so an old address never opens a
newer record. Postgres never does.
"""

from __future__ import annotations

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Column,
    Date,
    Enum,
    ForeignKey,
    Index,
    Integer,
    String,
    Table,
    Text,
    and_,
    or_,
)

from app.db import metadata

STAGES = ("new", "qualified", "proposal", "negotiation", "won", "lost")
OPEN_STAGES = ("new", "qualified", "proposal", "negotiation")
STATUSES = ("lead", "qualified", "customer")
ACTIVITY_TYPES = ("note", "call", "email")


def _choice(name: str, values: tuple[str, ...]) -> Enum:
    """A text column limited to the listed values, with a CHECK constraint in the database."""
    return Enum(
        *values,
        name=name,
        native_enum=False,
        create_constraint=True,
        length=16,
        validate_strings=True,
    )


def _person_column(name: str) -> Column:
    """The id of a person, or empty for a record from before they were kept. Not a foreign key."""
    return Column(name, String(64), nullable=True)


organizations = Table(
    "organizations",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("name", String(200), nullable=False),
    Column("website", String(200), nullable=False, default=""),
    Column("industry", String(200), nullable=False, default=""),
    Column("notes", Text, nullable=False, default=""),
    Column("created_at", String(32), nullable=False),
    Column("updated_at", String(32), nullable=False),
    _person_column("created_by"),
    _person_column("updated_by"),
    sqlite_autoincrement=True,
)

contacts = Table(
    "contacts",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("name", String(200), nullable=False),
    Column("email", String(200), nullable=False, default=""),
    Column("phone", String(40), nullable=False, default=""),
    Column("job_title", String(200), nullable=False, default=""),
    Column("organization_id", Integer, ForeignKey("organizations.id"), nullable=True),
    Column("status", _choice("contact_status", STATUSES), nullable=False, default="lead"),
    Column("created_at", String(32), nullable=False),
    Column("updated_at", String(32), nullable=False),
    _person_column("created_by"),
    _person_column("updated_by"),
    Index("ix_contacts_organization_id", "organization_id"),
    sqlite_autoincrement=True,
)

deals = Table(
    "deals",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("name", String(200), nullable=False),
    Column("organization_id", Integer, ForeignKey("organizations.id"), nullable=True),
    Column("contact_id", Integer, ForeignKey("contacts.id"), nullable=True),
    Column("stage", _choice("deal_stage", STAGES), nullable=False),
    # The largest value doesn't fit in Postgres's usual integer. SQLite's hold 64 bits already.
    Column("value_cents", BigInteger().with_variant(Integer, "sqlite"), nullable=False),
    Column("probability", Integer, nullable=False),
    Column("close_date", Date, nullable=False),
    Column("position", Integer, nullable=False),
    Column("created_at", String(32), nullable=False),
    Column("updated_at", String(32), nullable=False),
    _person_column("created_by"),
    _person_column("updated_by"),
    Index("ix_deals_stage_position", "stage", "position"),
    Index("ix_deals_close_date", "close_date"),
    Index("ix_deals_organization_id", "organization_id"),
    Index("ix_deals_contact_id", "contact_id"),
    sqlite_autoincrement=True,
)

activities = Table(
    "activities",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("type", _choice("activity_type", ACTIVITY_TYPES), nullable=False),
    Column("contact_id", Integer, ForeignKey("contacts.id"), nullable=True),
    Column("deal_id", Integer, ForeignKey("deals.id"), nullable=True),
    Column("description", String(2000), nullable=False),
    Column("occurred_at", String(32), nullable=False),
    Column("follow_up_date", Date, nullable=True),
    Column("is_done", Boolean, nullable=False, default=False),
    Column("created_at", String(32), nullable=False),
    Column("updated_at", String(32), nullable=False),
    _person_column("created_by"),
    _person_column("updated_by"),
    Index("ix_activities_contact_id", "contact_id"),
    Index("ix_activities_deal_id", "deal_id"),
    Index("ix_activities_follow_up_date", "follow_up_date"),
    sqlite_autoincrement=True,
)

stage_changes = Table(
    "stage_changes",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("deal_id", Integer, ForeignKey("deals.id"), nullable=False),
    Column("from_stage", _choice("from_stage", STAGES), nullable=False),
    Column("to_stage", _choice("to_stage", STAGES), nullable=False),
    Column("changed_at", String(32), nullable=False),
    Index("ix_stage_changes_deal_id", "deal_id"),
    sqlite_autoincrement=True,
)

people = Table(
    "people",
    metadata,
    Column("id", String(64), primary_key=True),
    Column("email", Text, nullable=False),
    Column("name", Text, nullable=False),
)

app_state = Table(
    "app_state",
    metadata,
    Column("key", String(64), primary_key=True),
    Column("value", String(200), nullable=False),
)

# Constraints written as SQLAlchemy expressions, so the schema needs no SQL text.
deals.append_constraint(CheckConstraint(deals.c.value_cents >= 0, name="deals_value_not_negative"))
deals.append_constraint(
    CheckConstraint(deals.c.probability.between(0, 100), name="deals_probability_range")
)
deals.append_constraint(CheckConstraint(deals.c.position >= 0, name="deals_position_not_negative"))

# Exactly one of contact_id and deal_id is set (R9, 4.3).
activities.append_constraint(
    CheckConstraint(
        or_(
            and_(activities.c.contact_id.is_not(None), activities.c.deal_id.is_(None)),
            and_(activities.c.contact_id.is_(None), activities.c.deal_id.is_not(None)),
        ),
        name="activities_one_record",
    )
)
