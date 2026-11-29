"""Stage change entries (R12) through the deal form. Moves on the board are in test_pipeline.py."""

from sqlalchemy import func, select

from app.crm.tables import stage_changes
from tests.helpers import make_deal


def _entries(client, deal_id):
    return [
        e
        for e in client.get(f"/api/deals/{deal_id}/timeline").json()
        if e["kind"] == "stage_change"
    ]


def test_every_stage_change_through_patch_adds_an_entry(client):
    deal = make_deal(client)
    for stage in ("qualified", "proposal", "negotiation", "won"):
        assert client.patch(f"/api/deals/{deal['id']}", json={"stage": stage}).status_code == 200
    pairs = [(e["from_stage"], e["to_stage"]) for e in _entries(client, deal["id"])]
    assert sorted(pairs) == sorted(
        [
            ("new", "qualified"),
            ("qualified", "proposal"),
            ("proposal", "negotiation"),
            ("negotiation", "won"),
        ]
    )
    assert all(e["at"].endswith("Z") for e in _entries(client, deal["id"]))


def test_no_entry_on_create(client):
    deal = make_deal(client, stage="negotiation")
    assert _entries(client, deal["id"]) == []


def test_no_entry_when_the_stage_stays_the_same(client):
    deal = make_deal(client, stage="proposal")
    client.patch(f"/api/deals/{deal['id']}", json={"stage": "proposal", "name": "Renamed"})
    client.patch(f"/api/deals/{deal['id']}", json={"value_cents": 5})
    assert _entries(client, deal["id"]) == []


def test_entries_cannot_be_edited(client):
    deal = make_deal(client)
    client.patch(f"/api/deals/{deal['id']}", json={"stage": "qualified"})
    entry_id = _entries(client, deal["id"])[0]["id"]
    # There is no endpoint for stage change entries, and activity edits do not reach them.
    assert client.patch(f"/api/stage-changes/{entry_id}", json={"to_stage": "won"}).status_code in (
        404,
        405,
    )
    assert client.delete(f"/api/stage-changes/{entry_id}").status_code in (404, 405)
    assert _entries(client, deal["id"])[0]["to_stage"] == "qualified"


def test_entries_are_removed_with_their_deal(client, engine):
    deal = make_deal(client)
    keep = make_deal(client, name="Keep")
    client.patch(f"/api/deals/{deal['id']}", json={"stage": "qualified"})
    client.patch(f"/api/deals/{keep['id']}", json={"stage": "qualified"})
    client.delete(f"/api/deals/{deal['id']}")
    with engine.connect() as conn:
        remaining = conn.execute(select(stage_changes.c.deal_id)).scalars().all()
    assert remaining == [keep["id"]]


def test_a_stage_change_on_patch_puts_the_card_at_the_bottom_and_renumbers(client):
    first = make_deal(client, name="First", stage="new")
    second = make_deal(client, name="Second", stage="new")
    target = make_deal(client, name="Target", stage="qualified")
    moved = client.patch(f"/api/deals/{first['id']}", json={"stage": "qualified"}).json()
    assert moved["position"] == 1
    assert client.get(f"/api/deals/{second['id']}").json()["position"] == 0
    assert client.get(f"/api/deals/{target['id']}").json()["position"] == 0


def test_a_failed_save_records_no_stage_change(client, engine):
    deal = make_deal(client)
    response = client.patch(
        f"/api/deals/{deal['id']}", json={"stage": "qualified", "contact_id": 999}
    )
    assert response.status_code == 422
    with engine.connect() as conn:
        assert conn.execute(select(func.count()).select_from(stage_changes)).scalar_one() == 0
    assert client.get(f"/api/deals/{deal['id']}").json()["stage"] == "new"
