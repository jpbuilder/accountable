"""Close dates and probability on a stage change (R13, R14, decisions 1 and 2).

The rules interact, so this file starts with the precedence table: what one save sets when it
changes the stage, with or without a probability and a close date.
"""

import pytest

from tests.helpers import make_deal

TODAY = "2026-11-23"  # conftest's fixed date
START_DATE = "2027-01-15"


@pytest.mark.parametrize(
    ("new_stage", "sent", "probability", "close_date"),
    [
        # Stage only: the usual probability; Won and Lost set today.
        ("proposal", {}, 50, START_DATE),
        ("won", {}, 100, TODAY),
        ("lost", {}, 0, TODAY),
        # Stage and probability: the typed probability is kept.
        ("proposal", {"probability": 40}, 40, START_DATE),
        ("won", {"probability": 90}, 90, TODAY),
        # Stage and close date: the sent date is kept, even for Won or Lost.
        ("won", {"close_date": "2026-11-20"}, 100, "2026-11-20"),
        ("lost", {"close_date": "2026-10-31"}, 0, "2026-10-31"),
        ("negotiation", {"close_date": "2027-02-01"}, 75, "2027-02-01"),
        # All three together.
        ("won", {"probability": 95, "close_date": "2026-11-21"}, 95, "2026-11-21"),
    ],
)
def test_precedence_table(client, new_stage, sent, probability, close_date):
    deal = make_deal(client, stage="qualified", probability=33, close_date=START_DATE)
    body = client.patch(f"/api/deals/{deal['id']}", json={"stage": new_stage, **sent}).json()
    assert body["stage"] == new_stage
    assert body["probability"] == probability
    assert body["close_date"] == close_date


def test_won_or_lost_sets_today(client):
    for stage in ("won", "lost"):
        deal = make_deal(client, close_date=START_DATE)
        assert (
            client.patch(f"/api/deals/{deal['id']}", json={"stage": stage}).json()["close_date"]
            == TODAY
        )


def test_the_same_save_with_a_date_keeps_that_date(client):
    deal = make_deal(client, close_date=START_DATE)
    body = client.patch(
        f"/api/deals/{deal['id']}", json={"stage": "won", "close_date": "2026-11-02"}
    ).json()
    assert body["close_date"] == "2026-11-02"


def test_a_move_to_an_open_stage_keeps_the_close_date(client):
    deal = make_deal(client, stage="won", close_date="2026-11-01")
    body = client.patch(f"/api/deals/{deal['id']}", json={"stage": "negotiation"}).json()
    assert body["close_date"] == "2026-11-01"
    assert body["is_late"] is True and body["days_late"] == 22


def test_a_hand_set_probability_stays_until_the_stage_changes(client):
    deal = make_deal(client, stage="proposal")
    client.patch(f"/api/deals/{deal['id']}", json={"probability": 65})
    assert (
        client.patch(f"/api/deals/{deal['id']}", json={"name": "Same stage"}).json()["probability"]
        == 65
    )
    assert (
        client.patch(f"/api/deals/{deal['id']}", json={"stage": "negotiation"}).json()[
            "probability"
        ]
        == 75
    )


@pytest.mark.parametrize(
    ("stage", "close_date"), [("won", TODAY), ("lost", TODAY), ("new", "2026-12-23")]
)
def test_a_deal_added_without_a_close_date(client, stage, close_date):
    # Added at Won or Lost, a deal closes today, as a move there does (R14). Otherwise in 30 days.
    assert make_deal(client, stage=stage)["close_date"] == close_date


def test_a_deal_added_at_won_keeps_a_sent_close_date(client):
    assert make_deal(client, stage="won", close_date="2026-11-02")["close_date"] == "2026-11-02"
