"""The sample data (spec 4.11, decision 11)."""

import itertools
from collections import Counter
from datetime import date, datetime
from zoneinfo import ZoneInfo

import pytest

from app.crm import rules
from app.crm.people import SAMPLE_DATA_PERSON
from app.crm.seed import DEFAULT, LARGE, build_sample_data

TODAY = date(2026, 11, 23)


@pytest.fixture(scope="module")
def data():
    return build_sample_data(TODAY)


def test_counts(data):
    assert len(data["organizations"]) == 20
    assert len(data["contacts"]) == 55
    assert len(data["deals"]) == 60
    assert 110 <= len(data["activities"]) <= 130


def test_six_industries(data):
    industries = {org["industry"] for org in data["organizations"]}
    assert industries == {
        "Software",
        "Manufacturing",
        "Retail",
        "Healthcare",
        "Logistics",
        "Professional services",
    }


def test_contact_statuses_and_some_without_an_organization(data):
    statuses = Counter(contact["status"] for contact in data["contacts"])
    assert statuses == {"lead": 15, "qualified": 10, "customer": 30}
    assert any(contact["organization_id"] is None for contact in data["contacts"])


def test_deals_at_every_stage(data):
    stages = Counter(deal["stage"] for deal in data["deals"])
    assert set(stages) == set(rules.STAGE_ORDER)
    assert stages["lost"] == 8


def test_four_late_deals_5_to_30_days_late(data):
    late = [
        deal for deal in data["deals"] if rules.is_late(deal["stage"], deal["close_date"], TODAY)
    ]
    assert len(late) == 4
    assert all(5 <= rules.days_late(deal["close_date"], TODAY) <= 30 for deal in late)


def test_open_deals_otherwise_close_in_the_coming_months(data):
    open_deals = [deal for deal in data["deals"] if rules.is_open(deal["stage"])]
    on_time = [deal for deal in open_deals if deal["close_date"] >= TODAY]
    assert len(on_time) == len(open_deals) - 4
    assert all(deal["close_date"] > TODAY for deal in on_time)


def test_a_won_deal_in_each_of_the_last_12_months(data):
    won_months = {
        (deal["close_date"].year, deal["close_date"].month)
        for deal in data["deals"]
        if deal["stage"] == "won"
    }
    assert set(rules.last_twelve_months(TODAY)) <= won_months
    assert all(deal["close_date"] <= TODAY for deal in data["deals"] if deal["stage"] == "won")


def test_lost_deals_are_in_the_past(data):
    assert all(deal["close_date"] < TODAY for deal in data["deals"] if deal["stage"] == "lost")


def test_some_deals_have_no_main_contact_or_no_organization(data):
    assert any(deal["contact_id"] is None for deal in data["deals"])
    assert any(deal["organization_id"] is None for deal in data["deals"])


def test_won_deals_main_contacts_are_customers(data):
    by_id = {contact["id"]: contact for contact in data["contacts"]}
    for deal in data["deals"]:
        if deal["stage"] == "won" and deal["contact_id"]:
            assert by_id[deal["contact_id"]]["status"] == "customer"


def test_every_deal_that_moved_has_stage_changes_that_end_at_its_stage(data):
    changes: dict[int, list[dict]] = {}
    for change in sorted(data["stage_changes"], key=lambda c: (c["changed_at"], c["id"])):
        changes.setdefault(change["deal_id"], []).append(change)
    for deal in data["deals"]:
        path = changes.get(deal["id"], [])
        if deal["stage"] == "new":
            assert path == []
        else:
            assert path, deal["name"]
            assert path[0]["from_stage"] == "new"
            assert path[-1]["to_stage"] == deal["stage"]
            for before, after in itertools.pairwise(path):
                assert before["to_stage"] == after["from_stage"]


def test_positions_run_from_zero_in_each_column(data):
    for stage in rules.STAGE_ORDER:
        positions = sorted(deal["position"] for deal in data["deals"] if deal["stage"] == stage)
        assert positions == list(range(len(positions)))


def test_activities_of_all_three_types_on_contacts_and_deals(data):
    assert {a["type"] for a in data["activities"]} == {"note", "call", "email"}
    assert any(a["contact_id"] for a in data["activities"])
    assert any(a["deal_id"] for a in data["activities"])
    assert all((a["contact_id"] is None) != (a["deal_id"] is None) for a in data["activities"])


def test_follow_up_counts(data):
    open_follow_ups = [a for a in data["activities"] if a["follow_up_date"] and not a["is_done"]]
    buckets = Counter(rules.follow_up_bucket(a["follow_up_date"], TODAY) for a in open_follow_ups)
    assert buckets["coming_up"] == 6
    assert buckets["overdue"] == 4
    assert buckets["later"] >= 1
    assert sum(1 for a in data["activities"] if a["follow_up_date"] and a["is_done"]) >= 3


def test_no_timestamp_is_today_or_later(data):
    # The sample data loads at any time of day, so nothing may be later than now.
    cutoff = TODAY.isoformat()
    assert all(a["occurred_at"][:10] <= cutoff for a in data["activities"])
    newest = max(
        [a["occurred_at"] for a in data["activities"]]
        + [c["changed_at"] for c in data["stage_changes"]]
    )
    assert newest < f"{TODAY.isoformat()}T23:59:59Z"


def test_the_output_is_the_same_on_every_run():
    assert build_sample_data(TODAY) == build_sample_data(TODAY)
    assert build_sample_data(TODAY, LARGE) == build_sample_data(TODAY, LARGE)


def test_dates_follow_the_load_day():
    later = build_sample_data(date(2027, 3, 1))
    won_months = {
        (d["close_date"].year, d["close_date"].month) for d in later["deals"] if d["stage"] == "won"
    }
    assert (2027, 3) in won_months and (2026, 4) in won_months


@pytest.mark.parametrize(
    "today", [date(2026, 1, 1), date(2026, 3, 1), date(2028, 2, 29), date(2026, 12, 31)]
)
def test_edge_days_still_give_valid_data(today):
    data = build_sample_data(today, DEFAULT)
    assert len(data["deals"]) == 60
    late = [d for d in data["deals"] if rules.is_late(d["stage"], d["close_date"], today)]
    assert len(late) == 4


def test_the_large_profile():
    data = build_sample_data(TODAY, LARGE)
    assert len(data["deals"]) == 500
    assert len(data["contacts"]) == 1000


def test_every_record_is_added_by_sample_data(data):
    for name in ("organizations", "contacts", "deals", "activities"):
        assert {(row["created_by"], row["updated_by"]) for row in data[name]} == {
            (SAMPLE_DATA_PERSON["id"], SAMPLE_DATA_PERSON["id"])
        }


@pytest.mark.parametrize("name", ["Pacific/Kiritimati", "Pacific/Niue", "UTC"])
def test_times_are_in_the_teams_zone(name):
    # Office hours for the team, and none on or after their today, wherever the server is.
    zone = ZoneInfo(name)
    for row in build_sample_data(TODAY, zone=zone)["activities"]:
        at = datetime.fromisoformat(row["occurred_at"]).astimezone(zone)
        assert 8 <= at.hour <= 17
        assert at.date() < TODAY
