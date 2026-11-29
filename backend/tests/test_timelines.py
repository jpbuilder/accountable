"""Timelines (R11, decision 3): what each one holds, newest first."""

from tests.helpers import make_activity, make_contact, make_deal


def _labels(entries):
    return [
        entry["activity"]["description"]
        if entry["kind"] == "activity"
        else f"{entry['from_stage']}>{entry['to_stage']}"
        for entry in entries
    ]


def test_contact_timeline_has_its_activities_and_its_deals_stage_changes(client):
    contact = make_contact(client)
    deal = make_deal(client, contact_id=contact["id"])
    other_deal = make_deal(client, name="Someone else's")
    make_activity(
        client,
        contact_id=contact["id"],
        description="Intro call",
        occurred_at="2026-11-01T09:00:00Z",
    )
    make_activity(
        client,
        deal_id=deal["id"],
        description="Logged on the deal",
        occurred_at="2026-11-02T09:00:00Z",
    )
    client.patch(f"/api/deals/{deal['id']}", json={"stage": "qualified"})
    client.patch(f"/api/deals/{other_deal['id']}", json={"stage": "qualified"})

    entries = client.get(f"/api/contacts/{contact['id']}/timeline").json()
    assert _labels(entries) == ["new>qualified", "Intro call"]
    stage_entry = entries[0]
    assert stage_entry["record_type"] == "deal"
    assert stage_entry["record_id"] == deal["id"]
    assert stage_entry["record_name"] == "Depot software"
    activity_entry = entries[1]
    assert (
        activity_entry["record_type"] == "contact" and activity_entry["record_name"] == "Priya Shah"
    )


def test_contact_timeline_leaves_out_activities_logged_on_deals(client):
    contact = make_contact(client)
    deal = make_deal(client, contact_id=contact["id"])
    make_activity(client, deal_id=deal["id"], description="On the deal")
    assert client.get(f"/api/contacts/{contact['id']}/timeline").json() == []


def test_deal_timeline_has_its_activities_and_stage_changes(client):
    contact = make_contact(client)
    deal = make_deal(client, contact_id=contact["id"])
    make_activity(
        client, deal_id=deal["id"], description="Proposal sent", occurred_at="2026-11-01T09:00:00Z"
    )
    make_activity(
        client,
        contact_id=contact["id"],
        description="On the contact",
        occurred_at="2026-11-02T09:00:00Z",
    )
    client.patch(f"/api/deals/{deal['id']}", json={"stage": "proposal"})
    client.patch(f"/api/deals/{deal['id']}", json={"stage": "negotiation"})
    entries = client.get(f"/api/deals/{deal['id']}/timeline").json()
    assert sorted(_labels(entries)) == sorted(
        ["proposal>negotiation", "new>proposal", "Proposal sent"]
    )
    assert entries[-1]["activity"]["description"] == "Proposal sent"
    assert all(entry["record_type"] == "deal" for entry in entries)


def test_timelines_are_newest_first(client):
    contact = make_contact(client)
    for description, at in [
        ("Second", "2026-11-10T09:00:00Z"),
        ("Third", "2026-11-20T09:00:00Z"),
        ("First", "2026-11-01T09:00:00Z"),
    ]:
        make_activity(client, contact_id=contact["id"], description=description, occurred_at=at)
    entries = client.get(f"/api/contacts/{contact['id']}/timeline").json()
    assert _labels(entries) == ["Third", "Second", "First"]
    assert [entry["at"] for entry in entries] == sorted(
        [entry["at"] for entry in entries], reverse=True
    )


def test_timeline_404(client):
    assert client.get("/api/contacts/9/timeline").status_code == 404
    assert client.get("/api/deals/9/timeline").json() == {"detail": "Deal not found."}
