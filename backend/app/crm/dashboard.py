"""The dashboard figures (R10, R11, R17). Every figure is worked out from the data."""

from __future__ import annotations

import calendar
from datetime import date, timedelta

from sqlalchemy import Engine, and_, select

from app.crm import rules
from app.crm.activities import recent_entries
from app.crm.tables import activities, contacts, deals, organizations


def _follow_ups(conn, today: date) -> list[dict]:
    """Follow-ups not done, overdue or due from today to seven days from today (R10)."""
    contact_orgs = organizations.alias("contact_orgs")
    deal_orgs = organizations.alias("deal_orgs")
    query = (
        select(
            activities,
            contacts.c.name.label("contact_name"),
            contact_orgs.c.name.label("contact_org"),
            deals.c.name.label("deal_name"),
            deal_orgs.c.name.label("deal_org"),
        )
        .select_from(
            activities.outerjoin(contacts, activities.c.contact_id == contacts.c.id)
            .outerjoin(contact_orgs, contacts.c.organization_id == contact_orgs.c.id)
            .outerjoin(deals, activities.c.deal_id == deals.c.id)
            .outerjoin(deal_orgs, deals.c.organization_id == deal_orgs.c.id)
        )
        .where(
            and_(
                activities.c.follow_up_date.is_not(None),
                activities.c.is_done.is_(False),
                activities.c.follow_up_date <= today + timedelta(days=rules.COMING_UP_DAYS),
            )
        )
        .order_by(activities.c.follow_up_date, activities.c.id)
    )
    result = []
    for row in conn.execute(query).mappings():
        due = row["follow_up_date"]
        bucket = rules.follow_up_bucket(due, today)
        on_contact = row["contact_id"] is not None
        result.append(
            {
                "activity_id": row["id"],
                "description": row["description"],
                "type": row["type"],
                "follow_up_date": due,
                "bucket": bucket,
                "days": abs((today - due).days),
                "record_type": "contact" if on_contact else "deal",
                "record_id": row["contact_id"] if on_contact else row["deal_id"],
                "record_name": row["contact_name"] if on_contact else row["deal_name"],
                "organization_name": row["contact_org"] if on_contact else row["deal_org"],
            }
        )
    return result


def get_dashboard(engine: Engine, today: date) -> dict:
    months = rules.last_twelve_months(today)
    first_year, first_month = months[0]
    window_start = date(first_year, first_month, 1)
    window_end = date(today.year, today.month, calendar.monthrange(today.year, today.month)[1])

    with engine.connect() as conn:
        rows = (
            conn.execute(
                select(deals.c.stage, deals.c.value_cents, deals.c.probability, deals.c.close_date)
            )
            .mappings()
            .all()
        )
        follow_ups = _follow_ups(conn, today)
        recent = recent_entries(conn, limit=10)

    by_month = {
        f"{year:04d}-{month:02d}": {"revenue_cents": 0, "deals_won": 0} for year, month in months
    }
    stage_counts: dict[str, int] = {stage: 0 for stage in rules.STAGE_ORDER}
    open_by_stage = {stage: {"count": 0, "value_cents": 0} for stage in rules.OPEN_STAGES}
    open_value = open_expected = open_count = 0

    for row in rows:
        stage = row["stage"]
        stage_counts[stage] += 1
        if rules.is_open(stage):
            open_count += 1
            open_value += row["value_cents"]
            open_expected += rules.expected_revenue_cents(row["value_cents"], row["probability"])
            open_by_stage[stage]["count"] += 1
            open_by_stage[stage]["value_cents"] += row["value_cents"]
        elif stage == "won" and window_start <= row["close_date"] <= window_end:
            month = by_month[row["close_date"].strftime("%Y-%m")]
            month["revenue_cents"] += row["value_cents"]
            month["deals_won"] += 1

    return {
        "today": today,
        "revenue_won": {
            "value_cents": sum(m["revenue_cents"] for m in by_month.values()),
            "count": sum(m["deals_won"] for m in by_month.values()),
        },
        "deals_won": {"count": sum(m["deals_won"] for m in by_month.values())},
        "open_pipeline": {"value_cents": open_value, "count": open_count},
        "expected_revenue": {"value_cents": open_expected, "count": open_count},
        "months": [{"month": key, **value} for key, value in by_month.items()],
        "open_by_stage": [{"stage": stage, **open_by_stage[stage]} for stage in rules.OPEN_STAGES],
        "funnel": [
            {"stage": stage, "count": count} for stage, count in rules.funnel_counts(stage_counts)
        ],
        "follow_ups": follow_ups,
        "recent": recent,
    }
