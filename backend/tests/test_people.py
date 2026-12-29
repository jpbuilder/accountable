"""Who added and last changed each record (R27, criterion 11)."""

import pytest
from sqlalchemy import insert, select

from app.auth import Person
from app.crm.tables import activities, contacts, deals, organizations, people
from tests.conftest import app_of, client_for, make_client
from tests.helpers import errors_by_field, make_activity, make_contact, make_deal, make_org
from tests.tokens import JANE, SAM

NOW = "2026-11-23T09:00:00Z"
BY_JANE = ("Jane Smith", "Jane Smith")
CHANGED_BY_SAM = ("Jane Smith", "Sam Lee")


def who(record):
    return (record["created_by"], record["updated_by"])


def read(client, kind, record_id):
    response = client.get(f"/api/{kind}/{record_id}")
    assert response.status_code == 200, response.text
    return response.json()


def saved_people(engine):
    with engine.connect() as conn:
        return {row.id: (row.email, row.name) for row in conn.execute(select(people))}


@pytest.mark.parametrize(
    ("kind", "make"),
    [("organizations", make_org), ("contacts", make_contact), ("deals", make_deal)],
)
def test_a_record_names_who_added_it_and_who_changed_it(client, sam_client, kind, make):
    record = make(client)
    assert who(record) == BY_JANE
    changed = sam_client.patch(f"/api/{kind}/{record['id']}", json={"name": "Renamed"})
    assert who(changed.json()) == CHANGED_BY_SAM
    assert who(read(client, kind, record["id"])) == CHANGED_BY_SAM
    assert [who(row) for row in client.get(f"/api/{kind}").json()] == [CHANGED_BY_SAM]


@pytest.mark.parametrize("on", ["contact", "deal"])
def test_an_activity_names_who_added_it_and_who_changed_it(client, sam_client, on):
    record = {"contact": make_contact, "deal": make_deal}[on](client)
    activity = make_activity(client, **{f"{on}_id": record["id"]})
    assert who(activity) == BY_JANE
    changed = sam_client.patch(f"/api/activities/{activity['id']}", json={"description": "New"})
    assert who(changed.json()) == CHANGED_BY_SAM
    (entry,) = client.get(f"/api/{on}s/{record['id']}/timeline").json()
    assert who(entry["activity"]) == CHANGED_BY_SAM
    (recent,) = client.get("/api/dashboard").json()["recent"]
    assert who(recent["activity"]) == CHANGED_BY_SAM


def test_the_records_listed_on_a_detail_page_have_names_too(client, sam_client):
    org = make_org(client)
    contact = make_contact(sam_client, organization_id=org["id"])
    make_deal(client, organization_id=org["id"], contact_id=contact["id"])
    detail = read(client, "organizations", org["id"])
    assert who(detail["contacts"][0]) == ("Sam Lee", "Sam Lee")
    assert who(detail["deals"][0]) == BY_JANE
    assert who(read(client, "contacts", contact["id"])["deals"][0]) == BY_JANE


# Linked records


def _win_by_saving(client, deal, contact):
    client.patch(f"/api/deals/{deal['id']}", json={"stage": "won"})


def _win_by_moving(client, deal, contact):
    client.post("/api/pipeline/move", json={"deal_id": deal["id"], "stage": "won", "position": 0})


def _win_by_adding(client, deal, contact):
    make_deal(client, name="Won at once", stage="won", contact_id=contact["id"])


@pytest.mark.parametrize("win", [_win_by_saving, _win_by_moving, _win_by_adding])
def test_a_contact_who_becomes_a_customer_was_changed_by_who_won_the_deal(client, sam_client, win):
    contact = make_contact(client)
    deal = make_deal(client, contact_id=contact["id"])
    win(sam_client, deal, contact)
    after = read(client, "contacts", contact["id"])
    assert after["status"] == "customer"
    assert who(after) == CHANGED_BY_SAM


def test_a_won_deals_new_main_contact_was_changed_by_who_set_it(client, sam_client):
    contact = make_contact(client)
    deal = make_deal(client, stage="won")
    sam_client.patch(f"/api/deals/{deal['id']}", json={"contact_id": contact["id"]})
    assert who(read(client, "contacts", contact["id"])) == CHANGED_BY_SAM


def test_winning_a_deal_does_not_change_a_contact_who_is_a_customer(client, sam_client):
    contact = make_contact(client, status="customer")
    deal = make_deal(client, contact_id=contact["id"])
    sam_client.patch(f"/api/deals/{deal['id']}", json={"stage": "won"})
    assert who(read(client, "contacts", contact["id"])) == BY_JANE


def test_links_cleared_by_a_delete_were_changed_by_who_deleted(client, sam_client):
    org = make_org(client)
    contact = make_contact(client, organization_id=org["id"])
    first = make_deal(client, name="First", organization_id=org["id"])
    second = make_deal(client, name="Second", contact_id=contact["id"])
    apart = make_deal(client, name="Apart")

    assert sam_client.delete(f"/api/organizations/{org['id']}").status_code == 204
    assert who(read(client, "contacts", contact["id"])) == CHANGED_BY_SAM
    assert who(read(client, "deals", first["id"])) == CHANGED_BY_SAM
    assert who(read(client, "deals", second["id"])) == BY_JANE

    assert sam_client.delete(f"/api/contacts/{contact['id']}").status_code == 204
    assert who(read(client, "deals", second["id"])) == CHANGED_BY_SAM
    assert who(read(client, "deals", apart["id"])) == BY_JANE


# Moves


def test_moving_a_card_within_its_column_changes_nobody(client, sam_client):
    deal_ids = [make_deal(client, name=name)["id"] for name in ("First", "Second", "Third")]
    before = {deal_id: read(client, "deals", deal_id) for deal_id in deal_ids}
    move = {"deal_id": deal_ids[2], "stage": "new", "position": 0}
    assert sam_client.post("/api/pipeline/move", json=move).status_code == 200
    for deal_id in deal_ids:
        after = read(client, "deals", deal_id)
        assert who(after) == BY_JANE
        assert after["updated_at"] == before[deal_id]["updated_at"]
    assert read(client, "deals", deal_ids[2])["position"] == 0


def test_moving_a_card_to_another_column_changes_only_that_deal(client, sam_client):
    moved, left = make_deal(client, name="Moved"), make_deal(client, name="Left")
    there = make_deal(client, name="There", stage="proposal")
    move = {"deal_id": moved["id"], "stage": "proposal", "position": 0}
    board = sam_client.post("/api/pipeline/move", json=move).json()
    shown = {deal["id"]: who(deal) for column in board["columns"] for deal in column["deals"]}
    assert shown == {moved["id"]: CHANGED_BY_SAM, left["id"]: BY_JANE, there["id"]: BY_JANE}


# Who it is


@pytest.mark.parametrize("field", ["created_by", "updated_by"])
@pytest.mark.parametrize("kind", ["organizations", "contacts", "deals", "activities"])
def test_a_request_cannot_name_the_person(client, kind, field):
    contact = make_contact(client)
    record = {
        "organizations": lambda: make_org(client),
        "contacts": lambda: contact,
        "deals": lambda: make_deal(client),
        "activities": lambda: make_activity(client, contact_id=contact["id"]),
    }[kind]()
    problem = {field: "This field is not recognised."}
    body = {
        "organizations": {"name": "New"},
        "contacts": {"name": "New"},
        "deals": {"name": "New", "stage": "new", "value_cents": 1},
        "activities": {"type": "note", "description": "New", "contact_id": contact["id"]},
    }[kind]
    created = client.post(f"/api/{kind}", json={**body, field: SAM.id})
    assert errors_by_field(created) == problem
    changed = client.patch(f"/api/{kind}/{record['id']}", json={field: SAM.id})
    assert errors_by_field(changed) == problem


def test_a_move_cannot_name_the_person(client):
    deal = make_deal(client)
    move = {"deal_id": deal["id"], "stage": "won", "position": 0, "updated_by": SAM.id}
    assert "updated_by" in errors_by_field(client.post("/api/pipeline/move", json=move))


def test_only_someone_who_saves_is_kept(client, sam_client, engine):
    make_org(client)
    sam_client.get("/api/organizations")
    assert saved_people(engine) == {JANE.id: (JANE.email, "Jane Smith")}


def test_a_save_that_fails_keeps_nobody(client, engine):
    assert client.patch("/api/organizations/1", json={"name": "Not there"}).status_code == 404
    assert saved_people(engine) == {}


def test_a_new_email_brings_the_name_up_to_date(client, engine):
    org = make_org(client)
    married = Person(id=JANE.id, email="jane.jones@example.com")
    make_org(client_for(app_of(client), married), name="Another")
    assert saved_people(engine) == {JANE.id: (married.email, "Jane Jones")}
    assert who(read(client, "organizations", org["id"])) == ("Jane Jones", "Jane Jones")


def test_the_sample_records_say_sample_data(db_path, today):
    with make_client(today, load_sample_data=True) as client:
        for kind in ("organizations", "contacts", "deals"):
            assert {who(row) for row in client.get(f"/api/{kind}").json()} == {
                ("Sample data", "Sample data")
            }
        recent = client.get("/api/dashboard").json()["recent"]
        added = {who(entry["activity"]) for entry in recent if entry["activity"]}
        assert added == {("Sample data", "Sample data")}
        changed = client.patch("/api/deals/1", json={"name": "Renamed"}).json()
        assert who(changed) == ("Sample data", "Jane Smith")


def test_an_older_record_has_no_name_until_someone_changes_it(client, engine):
    stamps = {"created_at": NOW, "updated_at": NOW}
    with engine.begin() as conn:
        conn.execute(insert(organizations).values(name="Old", **stamps))
        conn.execute(insert(contacts).values(name="Old", **stamps))
        conn.execute(
            insert(activities).values(
                type="note", contact_id=1, description="Old", occurred_at=NOW, **stamps
            )
        )
    assert who(read(client, "organizations", 1)) == (None, None)
    assert who(read(client, "contacts", 1)) == (None, None)
    (entry,) = client.get("/api/contacts/1/timeline").json()
    assert who(entry["activity"]) == (None, None)
    changed = client.patch("/api/organizations/1", json={"name": "Renamed"}).json()
    assert who(changed) == (None, "Jane Smith")


def test_only_ids_are_stored_on_a_record(client, engine):
    make_deal(client)
    with engine.connect() as conn:
        row = conn.execute(select(deals.c.created_by, deals.c.updated_by)).one()
    assert tuple(row) == (JANE.id, JANE.id)
