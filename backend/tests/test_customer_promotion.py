"""Won makes the main contact a customer (R14), through the deal form. The move case is in test_pipeline.py."""

import pytest

from tests.helpers import make_contact, make_deal


@pytest.mark.parametrize("status", ["lead", "qualified"])
def test_won_makes_a_lead_or_qualified_contact_a_customer(client, status):
    contact = make_contact(client, status=status)
    deal = make_deal(client, contact_id=contact["id"], stage="negotiation")
    client.patch(f"/api/deals/{deal['id']}", json={"stage": "won"})
    assert client.get(f"/api/contacts/{contact['id']}").json()["status"] == "customer"


def test_a_customer_stays_a_customer(client):
    contact = make_contact(client, status="customer")
    deal = make_deal(client, contact_id=contact["id"])
    client.patch(f"/api/deals/{deal['id']}", json={"stage": "won"})
    client.patch(f"/api/deals/{deal['id']}", json={"stage": "lost"})
    assert client.get(f"/api/contacts/{contact['id']}").json()["status"] == "customer"


@pytest.mark.parametrize("stage", ["qualified", "proposal", "negotiation", "lost"])
def test_other_stages_do_not_promote(client, stage):
    contact = make_contact(client)
    deal = make_deal(client, contact_id=contact["id"])
    client.patch(f"/api/deals/{deal['id']}", json={"stage": stage})
    assert client.get(f"/api/contacts/{contact['id']}").json()["status"] == "lead"


def test_creating_a_won_deal_does_not_promote(client):
    # Promotion follows a move to Won, and creating a deal is not a move.
    contact = make_contact(client)
    make_deal(client, contact_id=contact["id"], stage="won")
    assert client.get(f"/api/contacts/{contact['id']}").json()["status"] == "lead"


def test_the_contact_set_in_the_same_save_is_promoted(client):
    old = make_contact(client, name="Old")
    new = make_contact(client, name="New")
    deal = make_deal(client, contact_id=old["id"])
    client.patch(f"/api/deals/{deal['id']}", json={"stage": "won", "contact_id": new["id"]})
    assert client.get(f"/api/contacts/{new['id']}").json()["status"] == "customer"
    assert client.get(f"/api/contacts/{old['id']}").json()["status"] == "lead"


def test_won_with_no_main_contact_is_fine(client):
    deal = make_deal(client)
    assert client.patch(f"/api/deals/{deal['id']}", json={"stage": "won"}).json()["stage"] == "won"
