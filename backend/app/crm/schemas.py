"""Request and response models, and the validation rules in spec 4.6.

Messages are written for the person using the form, in plain business English. The forms apply the
same rules first; the server makes the final check.
"""

from __future__ import annotations

import re
from datetime import UTC, date, datetime
from typing import Annotated, Literal

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    StrictBool,
    StrictInt,
)
from pydantic_core import PydanticCustomError

StageName = Literal["new", "qualified", "proposal", "negotiation", "won", "lost"]
StatusName = Literal["lead", "qualified", "customer"]
ActivityType = Literal["note", "call", "email"]
Order = Literal["asc", "desc"]

MAX_VALUE_CENTS = 100_000_000 * 100  # $100,000,000
# The largest id Postgres can give a record. It refuses to look for a larger one.
MAX_ID = 2**31 - 1
EMAIL_SHAPE = re.compile(r"^[^@\s]+@[^@\s]+$")


def _error(message: str) -> PydanticCustomError:
    # Pydantic fills the template from the context, so the message is passed as a value. A message
    # used as the template itself would have any braces in it read as placeholders.
    return PydanticCustomError("invalid", "{message}", {"message": message})


def _check_storable(value: str) -> str:
    # Postgres can't hold a null character, in a record or in a search. SQLite can.
    if "\0" in value:
        raise _error("This text has a hidden character that can't be used. Type it again.")
    return value


def _trim(value: object) -> object:
    """The first step for every text field."""
    return _check_storable(value).strip() if isinstance(value, str) else value


def _required_text(limit: int, empty_message: str):
    def check(value: str) -> str:
        if not value:
            raise _error(empty_message)
        if len(value) > limit:
            raise _error(f"Use {limit:,} characters or fewer.")
        return value

    return check


def _optional_text(limit: int):
    def check(value: str) -> str:
        if len(value) > limit:
            raise _error(f"Use {limit:,} characters or fewer.")
        return value

    return check


def _none_to_empty(value: object) -> object:
    return "" if value is None else _trim(value)


def _check_email(value: str) -> str:
    if len(value) > 200:
        raise _error("Use 200 characters or fewer.")
    if value and not EMAIL_SHAPE.match(value):
        raise _error("Enter an email address, such as name@example.com.")
    return value


def _check_value_cents(value: int) -> int:
    if value < 0 or value > MAX_VALUE_CENTS:
        raise _error("Enter a value from $0 to $100,000,000.")
    return value


def _check_probability(value: int) -> int:
    if value < 0 or value > 100:
        raise _error("Enter a whole number from 0 to 100.")
    return value


def _check_not_future(value: datetime) -> datetime:
    if value.tzinfo is None:
        value = value.replace(tzinfo=UTC)
    try:
        value = value.astimezone(UTC)
    except (OverflowError, ValueError):
        # Such as the first minutes of year 1 in a time zone ahead of UTC.
        raise _error("Enter a real date and time.") from None
    # A minute of leeway for the gap between the form's clock reading and the request.
    if value.timestamp() > datetime.now(UTC).timestamp() + 60:
        raise _error("The date and time cannot be later than now.")
    return value


Name = Annotated[str, BeforeValidator(_trim), AfterValidator(_required_text(200, "Enter a name."))]
Short = Annotated[str, BeforeValidator(_none_to_empty), AfterValidator(_optional_text(200))]
Phone = Annotated[str, BeforeValidator(_none_to_empty), AfterValidator(_optional_text(40))]
Notes = Annotated[str, BeforeValidator(_none_to_empty), AfterValidator(_optional_text(5000))]
Email = Annotated[str, BeforeValidator(_none_to_empty), AfterValidator(_check_email)]
Description = Annotated[
    str, BeforeValidator(_trim), AfterValidator(_required_text(2000, "Enter a description."))
]
# The text in a search box. It has no limit, because it is never saved.
SearchText = Annotated[str, AfterValidator(_check_storable)]
ValueCents = Annotated[StrictInt, AfterValidator(_check_value_cents)]
Probability = Annotated[StrictInt, AfterValidator(_check_probability)]
OccurredAt = Annotated[datetime, AfterValidator(_check_not_future)]
# Who added or last changed a record, by name. None shows as "Not recorded" (R27).
PersonName = str | None
RecordId = Annotated[StrictInt, Field(ge=1, le=MAX_ID)]


class _Body(BaseModel):
    model_config = ConfigDict(extra="forbid")


# Organizations


class OrganizationCreate(_Body):
    name: Name
    website: Short = ""
    industry: Short = ""
    notes: Notes = ""


class OrganizationUpdate(_Body):
    name: Name | None = None
    website: Short | None = None
    industry: Short | None = None
    notes: Notes | None = None


class OrganizationRow(BaseModel):
    id: int
    name: str
    website: str
    industry: str
    notes: str
    contacts_count: int
    deals_count: int
    created_at: str
    updated_at: str
    created_by: PersonName
    updated_by: PersonName


class Link(BaseModel):
    id: int
    name: str


# Contacts


class ContactCreate(_Body):
    name: Name
    email: Email = ""
    phone: Phone = ""
    job_title: Short = ""
    organization_id: RecordId | None = None
    status: StatusName = "lead"


class ContactUpdate(_Body):
    name: Name | None = None
    email: Email | None = None
    phone: Phone | None = None
    job_title: Short | None = None
    organization_id: RecordId | None = None
    status: StatusName | None = None


class ContactRow(BaseModel):
    id: int
    name: str
    email: str
    phone: str
    job_title: str
    organization_id: int | None
    organization_name: str | None
    status: StatusName
    created_at: str
    updated_at: str
    created_by: PersonName
    updated_by: PersonName


class ContactLink(Link):
    status: StatusName


# Deals


class DealCreate(_Body):
    name: Name
    organization_id: RecordId | None = None
    contact_id: RecordId | None = None
    stage: StageName
    value_cents: ValueCents
    probability: Probability | None = None
    close_date: date | None = None


class DealUpdate(_Body):
    name: Name | None = None
    organization_id: RecordId | None = None
    contact_id: RecordId | None = None
    stage: StageName | None = None
    value_cents: ValueCents | None = None
    probability: Probability | None = None
    close_date: date | None = None


class DealRow(BaseModel):
    id: int
    name: str
    organization_id: int | None
    organization_name: str | None
    contact_id: int | None
    contact_name: str | None
    stage: StageName
    value_cents: int
    probability: int
    expected_revenue_cents: int
    close_date: date
    position: int
    is_late: bool
    days_late: int
    created_at: str
    updated_at: str
    created_by: PersonName
    updated_by: PersonName


class OrganizationDetail(OrganizationRow):
    contacts: list[ContactRow]
    deals: list[DealRow]


class ContactDetail(ContactRow):
    organization: Link | None
    deals: list[DealRow]


class DealDetail(DealRow):
    organization: Link | None
    contact: ContactLink | None


class OrganizationImpact(BaseModel):
    contacts: int
    deals: int


class ContactImpact(BaseModel):
    activities: int
    deals: int


class DealImpact(BaseModel):
    activities: int
    stage_changes: int


# Activities and timelines


class ActivityCreate(_Body):
    type: ActivityType
    contact_id: RecordId | None = None
    deal_id: RecordId | None = None
    description: Description
    occurred_at: OccurredAt | None = None
    follow_up_date: date | None = None
    is_done: StrictBool = False


class ActivityUpdate(_Body):
    type: ActivityType | None = None
    description: Description | None = None
    occurred_at: OccurredAt | None = None
    follow_up_date: date | None = None
    is_done: StrictBool | None = None


class Activity(BaseModel):
    id: int
    type: ActivityType
    contact_id: int | None
    deal_id: int | None
    description: str
    occurred_at: str
    follow_up_date: date | None
    is_done: bool
    created_at: str
    updated_at: str
    created_by: PersonName
    updated_by: PersonName


class TimelineEntry(BaseModel):
    """One entry in a timeline (R11): an activity or a stage change."""

    kind: Literal["activity", "stage_change"]
    id: int
    at: str
    # The record the entry relates to.
    record_type: Literal["contact", "deal"]
    record_id: int
    record_name: str
    # For activities.
    activity: Activity | None = None
    # For stage changes.
    from_stage: StageName | None = None
    to_stage: StageName | None = None


# Pipeline


class PipelineMove(_Body):
    deal_id: RecordId
    stage: StageName
    position: StrictInt


class Totals(BaseModel):
    count: int
    value_cents: int
    expected_revenue_cents: int


class PipelineColumn(BaseModel):
    stage: StageName
    totals: Totals
    deals: list[DealRow]


class Pipeline(BaseModel):
    columns: list[PipelineColumn]
    open_totals: Totals


# Search


class RecordMatch(Link):
    # Tells two contacts or deals of the same name apart.
    organization_name: str | None


class OrganizationMatches(BaseModel):
    results: list[Link]
    more: bool


class RecordMatches(BaseModel):
    results: list[RecordMatch]
    more: bool


class SearchResults(BaseModel):
    organizations: OrganizationMatches
    contacts: RecordMatches
    deals: RecordMatches


# Dashboard


class Figure(BaseModel):
    value_cents: int | None = None
    count: int


class MonthFigure(BaseModel):
    month: str  # YYYY-MM
    revenue_cents: int
    deals_won: int


class StageFigure(BaseModel):
    stage: StageName
    count: int
    value_cents: int


class FunnelStep(BaseModel):
    stage: StageName
    count: int


class FollowUp(BaseModel):
    activity_id: int
    description: str
    type: ActivityType
    follow_up_date: date
    bucket: Literal["overdue", "coming_up"]
    days: int  # days overdue, or days until due
    record_type: Literal["contact", "deal"]
    record_id: int
    record_name: str
    organization_name: str | None


class Dashboard(BaseModel):
    today: date
    revenue_won: Figure
    deals_won: Figure
    open_pipeline: Figure
    expected_revenue: Figure
    months: list[MonthFigure]
    open_by_stage: list[StageFigure]
    funnel: list[FunnelStep]
    follow_ups: list[FollowUp]
    recent: list[TimelineEntry]
