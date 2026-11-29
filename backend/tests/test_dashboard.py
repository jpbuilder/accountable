"""Dashboard figures with a fixed date (R10, R11, R17). Today is 23 Nov 2026."""

from datetime import timedelta

from tests.helpers import make_activity, make_contact, make_deal, make_org


def _dash(client):
    response = client.get("/api/dashboard")
    assert response.status_code == 200, response.text
    return response.json()


def test_an_empty_database_gives_zeros(client):
    dash = _dash(client)
    assert dash["today"] == "2026-11-23"
    assert dash["revenue_won"] == {"value_cents": 0, "count": 0}
    assert dash["deals_won"]["count"] == 0
    assert dash["open_pipeline"] == {"value_cents": 0, "count": 0}
    assert dash["expected_revenue"] == {"value_cents": 0, "count": 0}
    assert [m["month"] for m in dash["months"]] == [
        "2025-12",
        "2026-01",
        "2026-02",
        "2026-03",
        "2026-04",
        "2026-05",
        "2026-06",
        "2026-07",
        "2026-08",
        "2026-09",
        "2026-10",
        "2026-11",
    ]
    assert all(m["revenue_cents"] == 0 and m["deals_won"] == 0 for m in dash["months"])
    assert [s["stage"] for s in dash["open_by_stage"]] == [
        "new",
        "qualified",
        "proposal",
        "negotiation",
    ]
    assert [step["stage"] for step in dash["funnel"]] == [
        "new",
        "qualified",
        "proposal",
        "negotiation",
        "won",
    ]
    assert dash["follow_ups"] == [] and dash["recent"] == []


def _sample(client):
    """Won deals in three months, one outside the window, open deals and a lost one."""
    make_deal(client, name="W1", stage="won", value_cents=10_000_00, close_date="2026-11-02")
    make_deal(client, name="W2", stage="won", value_cents=5_000_00, close_date="2026-11-20")
    make_deal(client, name="W3", stage="won", value_cents=2_500_00, close_date="2026-03-15")
    make_deal(
        client, name="W4", stage="won", value_cents=1_000_00, close_date="2025-12-01"
    )  # first day in the window
    make_deal(
        client, name="Old", stage="won", value_cents=9_999_00, close_date="2025-11-30"
    )  # just outside
    make_deal(client, name="N", stage="new", value_cents=1_000_00)
    make_deal(client, name="Q", stage="qualified", value_cents=4_000_00)
    make_deal(client, name="P1", stage="proposal", value_cents=2_000_00)
    make_deal(client, name="P2", stage="proposal", value_cents=3_000_00, probability=40)
    make_deal(client, name="L", stage="lost", value_cents=8_000_00)


def test_the_four_figures(client):
    _sample(client)
    dash = _dash(client)
    assert dash["revenue_won"] == {"value_cents": 18_500_00, "count": 4}
    assert dash["deals_won"]["count"] == 4
    assert dash["open_pipeline"] == {"value_cents": 10_000_00, "count": 4}
    # 100 + 1,000 + 1,000 + 1,200
    assert dash["expected_revenue"] == {"value_cents": 3_300_00, "count": 4}


def test_months_and_bars(client):
    _sample(client)
    months = {m["month"]: m for m in _dash(client)["months"]}
    assert months["2026-11"] == {"month": "2026-11", "revenue_cents": 15_000_00, "deals_won": 2}
    assert months["2026-03"]["revenue_cents"] == 2_500_00 and months["2026-03"]["deals_won"] == 1
    assert months["2025-12"]["deals_won"] == 1
    assert months["2026-06"] == {"month": "2026-06", "revenue_cents": 0, "deals_won": 0}
    assert "2025-11" not in months


def test_stacked_values_by_open_stage(client):
    _sample(client)
    stages = {s["stage"]: s for s in _dash(client)["open_by_stage"]}
    assert stages["new"] == {"stage": "new", "count": 1, "value_cents": 1_000_00}
    assert stages["proposal"] == {"stage": "proposal", "count": 2, "value_cents": 5_000_00}
    assert stages["negotiation"] == {"stage": "negotiation", "count": 0, "value_cents": 0}


def test_the_funnel_is_cumulative_and_leaves_out_lost(client):
    _sample(client)
    funnel = {step["stage"]: step["count"] for step in _dash(client)["funnel"]}
    # Won 5 (all won deals, any date), Negotiation 0, Proposal 2, Qualified 1, New 1.
    assert funnel == {"won": 5, "negotiation": 5, "proposal": 7, "qualified": 8, "new": 9}


def test_follow_up_buckets(client, today):
    org = make_org(client, name="Kestrel Dental")
    contact = make_contact(client, name="Owen", organization_id=org["id"])
    deal = make_deal(client, name="Pilot", organization_id=org["id"])
    days = lambda n: (today + timedelta(days=n)).isoformat()
    make_activity(
        client, contact_id=contact["id"], description="Overdue 4", follow_up_date=days(-4)
    )
    make_activity(client, deal_id=deal["id"], description="Due today", follow_up_date=days(0))
    make_activity(client, contact_id=contact["id"], description="Due in 7", follow_up_date=days(7))
    make_activity(client, contact_id=contact["id"], description="Due in 8", follow_up_date=days(8))
    make_activity(
        client, contact_id=contact["id"], description="Done", follow_up_date=days(1), is_done=True
    )
    make_activity(client, contact_id=contact["id"], description="No follow-up")

    follow_ups = _dash(client)["follow_ups"]
    assert [(f["description"], f["bucket"], f["days"]) for f in follow_ups] == [
        ("Overdue 4", "overdue", 4),
        ("Due today", "coming_up", 0),
        ("Due in 7", "coming_up", 7),
    ]
    assert follow_ups[0]["record_type"] == "contact" and follow_ups[0]["record_name"] == "Owen"
    assert follow_ups[0]["organization_name"] == "Kestrel Dental"
    assert follow_ups[1]["record_type"] == "deal" and follow_ups[1]["record_name"] == "Pilot"
    assert follow_ups[1]["organization_name"] == "Kestrel Dental"


def test_the_10_newest_entries(client):
    contact = make_contact(client)
    deal = make_deal(client, contact_id=contact["id"])
    for day in range(1, 13):
        make_activity(
            client,
            contact_id=contact["id"],
            description=f"Day {day}",
            occurred_at=f"2026-11-{day:02d}T09:00:00Z",
        )
    client.patch(f"/api/deals/{deal['id']}", json={"stage": "qualified"})  # stamped now, so newest
    recent = _dash(client)["recent"]
    assert len(recent) == 10
    assert recent[0]["kind"] == "stage_change" and recent[0]["record_name"] == "Depot software"
    assert [e["activity"]["description"] for e in recent[1:]] == [
        f"Day {d}" for d in range(12, 3, -1)
    ]


def test_figures_change_after_a_deal_is_won(client):
    deal = make_deal(client, stage="negotiation", value_cents=7_500_00)
    before = _dash(client)
    client.post("/api/pipeline/move", json={"deal_id": deal["id"], "stage": "won", "position": 0})
    after = _dash(client)
    assert after["revenue_won"]["value_cents"] == before["revenue_won"]["value_cents"] + 7_500_00
    assert after["deals_won"]["count"] == before["deals_won"]["count"] + 1
    assert after["open_pipeline"]["count"] == before["open_pipeline"]["count"] - 1
    assert after["months"][-1]["deals_won"] == 1
    assert {s["stage"]: s["count"] for s in after["funnel"]}["won"] == 1
    assert after["recent"][0]["to_stage"] == "won"


def test_figures_change_after_a_follow_up_is_added_and_done(client, today):
    contact = make_contact(client)
    assert _dash(client)["follow_ups"] == []
    activity = make_activity(
        client, contact_id=contact["id"], follow_up_date=(today + timedelta(days=2)).isoformat()
    )
    assert [f["activity_id"] for f in _dash(client)["follow_ups"]] == [activity["id"]]
    client.patch(f"/api/activities/{activity['id']}", json={"is_done": True})
    assert _dash(client)["follow_ups"] == []
