"""Activities (R9): one record each, create, edit, delete and mark done."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import insert
from sqlalchemy.exc import IntegrityError

from app.crm.tables import activities
from tests.helpers import errors_by_field, make_activity, make_contact, make_deal


def test_log_on_a_contact(client):
    contact = make_contact(client)
    activity = make_activity(
        client, contact_id=contact["id"], type="email", description="Sent the quote"
    )
    assert activity["contact_id"] == contact["id"] and activity["deal_id"] is None
    assert activity["type"] == "email"
    assert activity["follow_up_date"] is None and activity["is_done"] is False


def test_log_on_a_deal(client):
    deal = make_deal(client)
    activity = make_activity(client, deal_id=deal["id"], type="note")
    assert activity["deal_id"] == deal["id"] and activity["contact_id"] is None


def test_the_time_defaults_to_now(client):
    contact = make_contact(client)
    before = datetime.now(UTC).replace(microsecond=0) - timedelta(seconds=1)
    activity = make_activity(client, contact_id=contact["id"])
    at = datetime.strptime(activity["occurred_at"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=UTC)
    assert before <= at <= datetime.now(UTC)


def test_exactly_one_of_contact_or_deal(client):
    contact = make_contact(client)
    deal = make_deal(client)
    both = client.post(
        "/api/activities",
        json={
            "type": "note",
            "description": "x",
            "contact_id": contact["id"],
            "deal_id": deal["id"],
        },
    )
    assert "contact_id" in errors_by_field(both)
    neither = client.post("/api/activities", json={"type": "note", "description": "x"})
    assert "contact_id" in errors_by_field(neither)


def test_the_check_constraint_backs_this_up(engine):
    now = "2026-11-23T09:00:00Z"
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(
            insert(activities).values(
                type="note",
                description="x",
                occurred_at=now,
                is_done=False,
                created_at=now,
                updated_at=now,
            )
        )


def test_the_record_must_exist(client):
    assert errors_by_field(
        client.post("/api/activities", json={"type": "note", "description": "x", "deal_id": 42})
    ) == {"deal_id": "This deal does not exist."}
    assert errors_by_field(
        client.post("/api/activities", json={"type": "note", "description": "x", "contact_id": 42})
    ) == {"contact_id": "This contact does not exist."}


def test_edit(client):
    contact = make_contact(client)
    activity = make_activity(client, contact_id=contact["id"])
    earlier = "2026-11-01T10:30:00Z"
    body = client.patch(
        f"/api/activities/{activity['id']}",
        json={
            "type": "note",
            "description": "  Rewritten ",
            "occurred_at": earlier,
            "follow_up_date": "2026-11-25",
        },
    ).json()
    assert body["type"] == "note"
    assert body["description"] == "Rewritten"
    assert body["occurred_at"] == earlier
    assert body["follow_up_date"] == "2026-11-25"
    assert body["contact_id"] == contact["id"]


def test_edit_cannot_move_the_activity_to_another_record(client):
    contact = make_contact(client)
    activity = make_activity(client, contact_id=contact["id"])
    response = client.patch(f"/api/activities/{activity['id']}", json={"deal_id": 1})
    assert "deal_id" in errors_by_field(response)


def test_mark_done_and_undo(client):
    contact = make_contact(client)
    activity = make_activity(client, contact_id=contact["id"], follow_up_date="2026-11-24")
    done = client.patch(f"/api/activities/{activity['id']}", json={"is_done": True}).json()
    assert done["is_done"] is True
    undone = client.patch(f"/api/activities/{activity['id']}", json={"is_done": False}).json()
    assert undone["is_done"] is False


def test_done_only_means_something_with_a_follow_up_date(client):
    contact = make_contact(client)
    no_date = make_activity(client, contact_id=contact["id"], is_done=True)
    assert no_date["is_done"] is False
    with_date = make_activity(
        client, contact_id=contact["id"], follow_up_date="2026-11-24", is_done=True
    )
    assert with_date["is_done"] is True
    # Clearing the follow-up date clears done as well.
    cleared = client.patch(
        f"/api/activities/{with_date['id']}", json={"follow_up_date": None}
    ).json()
    assert cleared["follow_up_date"] is None and cleared["is_done"] is False


def test_delete(client):
    contact = make_contact(client)
    activity = make_activity(client, contact_id=contact["id"])
    assert client.delete(f"/api/activities/{activity['id']}").status_code == 204
    assert client.delete(f"/api/activities/{activity['id']}").json() == {
        "detail": "Activity not found."
    }
    assert (
        client.patch(f"/api/activities/{activity['id']}", json={"is_done": True}).status_code == 404
    )


def test_edit_refuses_an_empty_description(client):
    contact = make_contact(client)
    activity = make_activity(client, contact_id=contact["id"])
    assert errors_by_field(
        client.patch(f"/api/activities/{activity['id']}", json={"description": None})
    ) == {"description": "Enter a description."}
