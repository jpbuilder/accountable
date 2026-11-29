"""Deals through the API (R6, R7, R13, decision 15)."""

from datetime import timedelta

import pytest

from tests.helpers import errors_by_field, make_contact, make_deal, make_org, names


def test_create_with_links(client):
    org = make_org(client)
    contact = make_contact(client, organization_id=org["id"])
    deal = make_deal(
        client,
        organization_id=org["id"],
        contact_id=contact["id"],
        stage="proposal",
        value_cents=6_400_000,
        close_date="2027-01-15",
    )
    assert deal["organization"] == {"id": org["id"], "name": "Northgate Logistics"}
    assert deal["contact"] == {"id": contact["id"], "name": "Priya Shah", "status": "lead"}
    assert deal["organization_name"] == "Northgate Logistics"
    assert deal["contact_name"] == "Priya Shah"
    assert deal["close_date"] == "2027-01-15"


def test_a_deal_may_have_no_organization_and_no_contact(client):
    deal = make_deal(client)
    assert deal["organization"] is None and deal["contact"] is None


def test_a_new_deals_close_date_is_30_days_from_today(client, today):
    deal = make_deal(client)
    assert deal["close_date"] == (today + timedelta(days=30)).isoformat()


@pytest.mark.parametrize(
    ("stage", "usual"), [("new", 10), ("qualified", 25), ("negotiation", 75), ("won", 100)]
)
def test_a_new_deal_takes_its_stages_usual_probability(client, stage, usual):
    assert make_deal(client, stage=stage)["probability"] == usual


def test_a_new_deal_keeps_a_typed_probability(client):
    assert make_deal(client, stage="proposal", probability=35)["probability"] == 35


def test_creating_adds_no_stage_change(client):
    deal = make_deal(client, stage="won")
    assert client.get(f"/api/deals/{deal['id']}/delete-impact").json()["stage_changes"] == 0


def test_expected_revenue_is_rounded_to_the_cent(client):
    deal = make_deal(client, value_cents=12_345, probability=10)
    assert deal["expected_revenue_cents"] == 1_235
    assert (
        make_deal(client, value_cents=2_500_000, stage="proposal")["expected_revenue_cents"]
        == 1_250_000
    )


def test_late_marker(client, today):
    late = make_deal(client, stage="proposal", close_date=(today - timedelta(days=21)).isoformat())
    assert late["is_late"] is True and late["days_late"] == 21
    due_today = make_deal(client, stage="proposal", close_date=today.isoformat())
    assert due_today["is_late"] is False and due_today["days_late"] == 0
    won_long_ago = make_deal(client, stage="won", close_date="2026-01-01")
    assert won_long_ago["is_late"] is False


def test_missing_links_are_a_422(client):
    errors = errors_by_field(
        client.post(
            "/api/deals",
            json={
                "name": "D",
                "stage": "new",
                "value_cents": 1,
                "organization_id": 5,
                "contact_id": 6,
            },
        )
    )
    assert errors == {"organization_id": "This organization does not exist."}
    errors = errors_by_field(
        client.post(
            "/api/deals", json={"name": "D", "stage": "new", "value_cents": 1, "contact_id": 6}
        )
    )
    assert errors == {"contact_id": "This contact does not exist."}


def test_stage_and_value_are_required(client):
    errors = errors_by_field(client.post("/api/deals", json={"name": "D"}))
    assert set(errors) == {"stage", "value_cents"}


def test_update_fields_without_a_stage_change(client):
    deal = make_deal(client, stage="proposal")
    body = client.patch(
        f"/api/deals/{deal['id']}", json={"name": "Renamed", "value_cents": 500, "probability": 60}
    ).json()
    assert (body["name"], body["value_cents"], body["probability"], body["stage"]) == (
        "Renamed",
        500,
        60,
        "proposal",
    )
    # A probability set by hand stays while the stage does not change.
    body = client.patch(f"/api/deals/{deal['id']}", json={"value_cents": 900}).json()
    assert body["probability"] == 60


def test_update_refuses_nulls_for_required_fields(client):
    deal = make_deal(client)
    for field in ("name", "stage", "value_cents", "close_date", "probability"):
        assert field in errors_by_field(
            client.patch(f"/api/deals/{deal['id']}", json={field: None})
        )


def test_delete_and_404(client):
    deal = make_deal(client)
    assert client.delete(f"/api/deals/{deal['id']}").status_code == 204
    assert client.get(f"/api/deals/{deal['id']}").json() == {"detail": "Deal not found."}


def test_sorts_by_close_date_soonest_first_by_default(client):
    make_deal(client, name="Later", close_date="2027-03-01")
    make_deal(client, name="Soonest", close_date="2026-12-01")
    make_deal(client, name="Middle", close_date="2027-01-01")
    assert names(client.get("/api/deals").json()) == ["Soonest", "Middle", "Later"]


def test_search_matches_name_and_organization(client):
    org = make_org(client, name="Bluepine Foods")
    make_deal(client, name="Menu rollout", organization_id=org["id"])
    make_deal(client, name="Catering POS")
    make_deal(client, name="Bluepine expansion")
    assert names(client.get("/api/deals", params={"q": "bluepine", "sort": "name"}).json()) == [
        "Bluepine expansion",
        "Menu rollout",
    ]
    assert names(client.get("/api/deals", params={"q": "pos"}).json()) == ["Catering POS"]


def test_stage_filter(client):
    make_deal(client, name="A", stage="new")
    make_deal(client, name="B", stage="won")
    assert names(client.get("/api/deals", params={"stage": "won"}).json()) == ["B"]
    assert len(client.get("/api/deals", params={"stage": "all"}).json()) == 2


def test_sort_by_each_column(client):
    org_z = make_org(client, name="Zulu Ltd")
    org_a = make_org(client, name="Alpha Ltd")
    contact = make_contact(client, name="Carla")
    make_deal(
        client,
        name="One",
        stage="won",
        value_cents=100,
        organization_id=org_z["id"],
        close_date="2026-12-03",
    )
    make_deal(
        client,
        name="Two",
        stage="new",
        value_cents=300,
        organization_id=org_a["id"],
        contact_id=contact["id"],
        close_date="2026-12-01",
    )
    make_deal(client, name="Three", stage="proposal", value_cents=200, close_date="2026-12-02")

    def order(sort, direction="asc"):
        return names(client.get("/api/deals", params={"sort": sort, "order": direction}).json())

    assert order("name") == ["One", "Three", "Two"]
    assert order("organization") == ["Two", "One", "Three"]
    assert order("contact") == ["Two", "One", "Three"]
    assert order("stage") == ["Two", "Three", "One"]  # pipeline order, not alphabetical
    assert order("value") == ["One", "Three", "Two"]
    assert order("value", "desc") == ["Two", "Three", "One"]
    assert order("probability") == ["Two", "Three", "One"]  # 10, 50, 100
    # Expected revenue: One 100, Two 30, Three 100 -> ties broken by name.
    assert order("expected_revenue") == ["Two", "One", "Three"]
    assert order("close_date", "desc") == ["One", "Three", "Two"]


def test_rows_carry_names_for_the_table(client):
    org = make_org(client)
    contact = make_contact(client)
    make_deal(client, organization_id=org["id"], contact_id=contact["id"])
    row = client.get("/api/deals").json()[0]
    for key in (
        "organization_name",
        "contact_name",
        "expected_revenue_cents",
        "is_late",
        "days_late",
        "position",
    ):
        assert key in row


def test_new_deals_go_to_the_bottom_of_their_column(client):
    first = make_deal(client, stage="qualified")
    second = make_deal(client, stage="qualified")
    other = make_deal(client, stage="new")
    assert (first["position"], second["position"], other["position"]) == (0, 1, 0)
