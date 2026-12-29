"""The pure rules in spec 4.4."""

from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from app.crm import rules
from app.crm.rules import TimelineKey

TODAY = date(2026, 11, 23)


@pytest.mark.parametrize(
    ("stage", "expected"),
    [
        ("new", 10),
        ("qualified", 25),
        ("proposal", 50),
        ("negotiation", 75),
        ("won", 100),
        ("lost", 0),
    ],
)
def test_usual_probability_gives_the_r13_values(stage, expected):
    assert rules.usual_probability(stage) == expected


def test_expected_revenue_is_value_times_probability():
    assert rules.expected_revenue_cents(1_250_000, 50) == 625_000
    assert rules.expected_revenue_cents(0, 75) == 0
    assert rules.expected_revenue_cents(999, 0) == 0
    assert rules.expected_revenue_cents(999, 100) == 999


def test_expected_revenue_rounds_half_up():
    # 1 cent at 50% is exactly half a cent: rounds up to 1.
    assert rules.expected_revenue_cents(1, 50) == 1
    # 3 cents at 50% is 1.5 cents: rounds up to 2 (not to the even 2 by luck: check 5 cents too).
    assert rules.expected_revenue_cents(3, 50) == 2
    assert rules.expected_revenue_cents(5, 50) == 3
    # 1 cent at 49% is 0.49 cents: rounds down.
    assert rules.expected_revenue_cents(1, 49) == 0
    # $123.45 at 10% is 1234.5 cents: rounds up to 1235.
    assert rules.expected_revenue_cents(12_345, 10) == 1_235


@pytest.mark.parametrize("stage", ["new", "qualified", "proposal", "negotiation"])
def test_open_stages(stage):
    assert rules.is_open(stage)


@pytest.mark.parametrize("stage", ["won", "lost"])
def test_closed_stages(stage):
    assert not rules.is_open(stage)


def test_is_late_is_false_for_a_close_date_of_today():
    assert not rules.is_late("proposal", TODAY, TODAY)


def test_is_late_is_true_from_yesterday_back():
    assert rules.is_late("proposal", date(2026, 11, 22), TODAY)
    assert rules.is_late("new", date(2025, 1, 1), TODAY)


def test_is_late_is_false_for_a_future_close_date():
    assert not rules.is_late("negotiation", date(2026, 11, 24), TODAY)


@pytest.mark.parametrize("stage", ["won", "lost"])
def test_closed_deals_are_never_late(stage):
    assert not rules.is_late(stage, date(2026, 1, 1), TODAY)


def test_days_late():
    assert rules.days_late(date(2026, 11, 22), TODAY) == 1
    assert rules.days_late(date(2026, 10, 24), TODAY) == 30
    assert rules.days_late(TODAY, TODAY) == 0


def test_probability_after_stage_change_keeps_a_typed_value():
    assert rules.probability_after_stage_change(40, "proposal") == 40
    assert rules.probability_after_stage_change(0, "won") == 0


def test_probability_after_stage_change_otherwise_uses_the_usual_one():
    assert rules.probability_after_stage_change(None, "proposal") == 50
    assert rules.probability_after_stage_change(None, "won") == 100
    assert rules.probability_after_stage_change(None, "lost") == 0


@pytest.mark.parametrize(
    ("due", "bucket"),
    [
        (date(2026, 11, 22), "overdue"),  # yesterday
        (date(2026, 1, 1), "overdue"),
        (date(2026, 11, 23), "coming_up"),  # today
        (date(2026, 11, 30), "coming_up"),  # today plus 7
        (date(2026, 12, 1), "later"),  # today plus 8
    ],
)
def test_follow_up_bucket_at_the_edges(due, bucket):
    assert rules.follow_up_bucket(due, TODAY) == bucket


def test_last_twelve_months_ends_with_the_current_month():
    months = rules.last_twelve_months(TODAY)
    assert len(months) == 12
    assert months[0] == (2025, 12)
    assert months[-1] == (2026, 11)


def test_last_twelve_months_across_the_year_boundary():
    months = rules.last_twelve_months(date(2026, 3, 31))
    assert months == [
        (2025, 4),
        (2025, 5),
        (2025, 6),
        (2025, 7),
        (2025, 8),
        (2025, 9),
        (2025, 10),
        (2025, 11),
        (2025, 12),
        (2026, 1),
        (2026, 2),
        (2026, 3),
    ]


def test_last_twelve_months_in_december_and_january():
    assert rules.last_twelve_months(date(2026, 12, 1))[0] == (2026, 1)
    assert rules.last_twelve_months(date(2027, 1, 15))[0] == (2026, 2)


def test_funnel_counts_are_cumulative_and_leave_out_lost():
    counts = {"new": 8, "qualified": 6, "proposal": 5, "negotiation": 3, "won": 30, "lost": 8}
    assert rules.funnel_counts(counts) == [
        ("new", 52),
        ("qualified", 44),
        ("proposal", 38),
        ("negotiation", 33),
        ("won", 30),
    ]


def test_funnel_counts_with_missing_stages():
    assert rules.funnel_counts({"lost": 4}) == [
        ("new", 0),
        ("qualified", 0),
        ("proposal", 0),
        ("negotiation", 0),
        ("won", 0),
    ]
    assert rules.funnel_counts({"proposal": 2}) == [
        ("new", 2),
        ("qualified", 2),
        ("proposal", 2),
        ("negotiation", 0),
        ("won", 0),
    ]


def test_timeline_order_is_newest_first():
    entries = [
        TimelineKey("2026-11-20T09:00:00Z", "activity", 1),
        TimelineKey("2026-11-22T09:00:00Z", "stage_change", 2),
        TimelineKey("2026-11-21T09:00:00Z", "activity", 3),
    ]
    ordered = rules.timeline_order(entries, key=lambda entry: entry)
    assert [entry.id for entry in ordered] == [2, 3, 1]


def test_timeline_order_breaks_ties_by_kind_then_by_id():
    at = "2026-11-22T09:00:00Z"
    entries = [
        TimelineKey(at, "stage_change", 5),
        TimelineKey(at, "activity", 7),
        TimelineKey(at, "activity", 9),
        TimelineKey(at, "stage_change", 6),
    ]
    ordered = rules.timeline_order(entries, key=lambda entry: entry)
    assert [(entry.kind, entry.id) for entry in ordered] == [
        ("activity", 9),
        ("activity", 7),
        ("stage_change", 6),
        ("stage_change", 5),
    ]


def test_column_positions_run_from_zero_with_no_gaps():
    assert rules.column_positions([42, 7, 19]) == {42: 0, 7: 1, 19: 2}


def test_clamp_position():
    assert rules.clamp_position(-3, 4) == 0
    assert rules.clamp_position(2, 4) == 2
    assert rules.clamp_position(99, 4) == 4
    assert rules.clamp_position(0, 0) == 0


@pytest.mark.parametrize(
    ("email", "name"),
    [
        ("jane.smith@company.com", "Jane Smith"),
        ("sam_lee@company.com", "Sam Lee"),
        ("mary-ann.jones@company.com", "Mary Ann Jones"),
        ("info@company.com", "Info"),
        ("jane.smith+crm@company.com", "Jane Smith"),
        ("jane+a.b+c@company.com", "Jane"),
        ("..jane__smith-@company.com", "Jane Smith"),
        ("JSmith@company.com", "JSmith"),
        ("jane.o2@company.com", "Jane O2"),
        ("élodie.martin@company.com", "Élodie Martin"),
        # Nothing is left before the @, so the email is all there is to show.
        ("+crm@company.com", "+crm@company.com"),
        ("._-@company.com", "._-@company.com"),
        ("", ""),
    ],
)
def test_a_persons_name_comes_from_their_email(email, name):
    assert rules.person_name(email) == name


@pytest.mark.parametrize(
    ("name", "expected"),
    [
        ("Jane Smith", "JS"),
        ("Mary Ann Jones", "MJ"),
        ("Info", "I"),
        ("élodie martin", "ÉM"),
        ("+crm@company.com", "+"),
        ("", ""),
    ],
)
def test_initials_are_the_first_and_last_words(name, expected):
    assert rules.initials(name) == expected


@pytest.mark.parametrize(
    ("zone", "moment", "expected"),
    [
        # New York is five hours behind UTC in November, so its midnight is 05:00 UTC.
        ("America/New_York", datetime(2026, 11, 24, 4, 59, 59, tzinfo=UTC), date(2026, 11, 23)),
        ("America/New_York", datetime(2026, 11, 24, 5, 0, tzinfo=UTC), date(2026, 11, 24)),
        # And four hours behind in summer.
        ("America/New_York", datetime(2026, 7, 1, 3, 59, 59, tzinfo=UTC), date(2026, 6, 30)),
        ("America/New_York", datetime(2026, 7, 1, 4, 0, tzinfo=UTC), date(2026, 7, 1)),
        # Auckland is thirteen hours ahead in November.
        ("Pacific/Auckland", datetime(2026, 11, 23, 10, 59, 59, tzinfo=UTC), date(2026, 11, 23)),
        ("Pacific/Auckland", datetime(2026, 11, 23, 11, 0, tzinfo=UTC), date(2026, 11, 24)),
    ],
)
def test_today_changes_at_midnight_in_the_teams_zone(zone, moment, expected):
    assert rules.today_in(ZoneInfo(zone), moment) == expected


def test_today_reads_the_clock_when_no_moment_is_given():
    # These two zones are 25 hours apart, so their dates always differ, whatever the time is now.
    ahead = rules.today_in(ZoneInfo("Pacific/Kiritimati"))
    behind = rules.today_in(ZoneInfo("Pacific/Niue"))
    assert ahead - behind in (timedelta(days=1), timedelta(days=2))
