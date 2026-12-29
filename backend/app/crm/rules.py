"""The pure rules of the CRM (spec 4.4). No database, no clock: every input is an argument.

The one exception is today_in, which reads the clock unless it is given a moment.
"""

from __future__ import annotations

import re
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta, tzinfo
from typing import Literal

Stage = Literal["new", "qualified", "proposal", "negotiation", "won", "lost"]

STAGE_ORDER: tuple[Stage, ...] = ("new", "qualified", "proposal", "negotiation", "won", "lost")
OPEN_STAGES: tuple[Stage, ...] = ("new", "qualified", "proposal", "negotiation")
FUNNEL_STAGES: tuple[Stage, ...] = ("new", "qualified", "proposal", "negotiation", "won")

STAGE_LABELS: dict[str, str] = {
    "new": "New",
    "qualified": "Qualified",
    "proposal": "Proposal",
    "negotiation": "Negotiation",
    "won": "Won",
    "lost": "Lost",
}

_USUAL_PROBABILITY: dict[str, int] = {
    "new": 10,
    "qualified": 25,
    "proposal": 50,
    "negotiation": 75,
    "won": 100,
    "lost": 0,
}

COMING_UP_DAYS = 7


def usual_probability(stage: str) -> int:
    """The usual probability of close for a stage, in percent (R13)."""
    return _USUAL_PROBABILITY[stage]


def expected_revenue_cents(value_cents: int, probability: int) -> int:
    """Value times probability, rounded half up to the cent (R13). Both inputs are zero or more."""
    return (value_cents * probability + 50) // 100


def is_open(stage: str) -> bool:
    """True for New, Qualified, Proposal and Negotiation."""
    return stage in OPEN_STAGES


def is_late(stage: str, close_date: date, today: date) -> bool:
    """A deal is late when it is open and its close date is before today (R6)."""
    return is_open(stage) and close_date < today


def days_late(close_date: date, today: date) -> int:
    """Today minus the close date, in days."""
    return (today - close_date).days


def probability_after_stage_change(requested: int | None, new_stage: str) -> int:
    """The probability after a stage change (R13, decision 1).

    A probability sent with the same save is kept. Otherwise the deal takes the new stage's usual
    probability.
    """
    if requested is not None:
        return requested
    return usual_probability(new_stage)


FollowUpBucket = Literal["overdue", "coming_up", "later"]


def follow_up_bucket(due: date, today: date) -> FollowUpBucket:
    """Overdue before today; coming up from today to seven days from today, inclusive (R10)."""
    if due < today:
        return "overdue"
    if due <= today + timedelta(days=COMING_UP_DAYS):
        return "coming_up"
    return "later"


def last_twelve_months(today: date) -> list[tuple[int, int]]:
    """The 12 calendar months as (year, month), oldest first, ending with today's month (R17)."""
    months: list[tuple[int, int]] = []
    year, month = today.year, today.month
    for _ in range(12):
        months.append((year, month))
        month -= 1
        if month == 0:
            year, month = year - 1, 12
    months.reverse()
    return months


def funnel_counts(stage_counts: Mapping[str, int]) -> list[tuple[str, int]]:
    """Cumulative counts from New to Won (R17, decision 7).

    Each stage counts the deals now at that stage or further on. Lost deals are left out.
    """
    result: list[tuple[str, int]] = []
    running = 0
    for stage in reversed(FUNNEL_STAGES):
        running += stage_counts.get(stage, 0)
        result.append((stage, running))
    result.reverse()
    return result


# When two entries have the same time, activities come before stage changes.
_KIND_RANK = {"activity": 0, "stage_change": 1}


@dataclass(frozen=True)
class TimelineKey:
    at: str  # ISO 8601 UTC timestamp with a Z suffix, so text order is time order
    kind: str  # "activity" or "stage_change"
    id: int


def timeline_order[T](entries: Iterable[T], key: Callable[[T], TimelineKey]) -> list[T]:
    """Newest first. Ties are broken by kind, then by id, newest id first (R11, 4.4).

    `key` gives each entry's time, kind and id.
    """

    def sort_key(entry: T) -> tuple[str, int, int]:
        k = key(entry)
        return (k.at, -_KIND_RANK[k.kind], k.id)

    return sorted(entries, key=sort_key, reverse=True)


def column_positions(ids: Sequence[int]) -> dict[int, int]:
    """Positions from 0 with no gaps, in the order given (4.10)."""
    return {deal_id: position for position, deal_id in enumerate(ids)}


def clamp_position(position: int, column_length: int) -> int:
    """A target position clamped to 0 .. column_length (the end of the column)."""
    return max(0, min(position, column_length))


def person_name(email: str) -> str:
    """A person's name from their email: jane.smith@company.com is Jane Smith (R28)."""
    before_at = email.partition("@")[0]
    words = re.split(r"[._-]+", before_at.partition("+")[0])
    return " ".join(word[0].upper() + word[1:] for word in words if word) or email


def initials(name: str) -> str:
    """The first letters of the first and last words, or one letter for a name of one word (R28)."""
    words = name.split()
    ends = words if len(words) < 2 else [words[0], words[-1]]
    return "".join(word[0].upper() for word in ends)


def today_in(zone: tzinfo, moment: datetime | None = None) -> date:
    """The calendar date in a time zone, whatever zone this computer is in (R30)."""
    return (moment or datetime.now(UTC)).astimezone(zone).date()
