"""Delete clean-up (R8, 4.10, decisions 4 and 14), the delete-impact counts, and all-or-nothing deletes."""

import pytest
from sqlalchemy import func, select

from app.crm import records
from app.crm.tables import activities, contacts, deals, organizations, stage_changes
from tests.helpers import make_activity, make_contact, make_deal, make_org
from tests.tokens import JANE


def _count(engine, table, condition=None):
    query = select(func.count()).select_from(table)
    if condition is not None:
        query = query.where(condition)
    with engine.connect() as conn:
        return conn.execute(query).scalar_one()


@pytest.fixture
def linked(client):
    """An organization with 2 contacts and 3 deals, activities and a stage change."""
    org = make_org(client)
    ana = make_contact(client, name="Ana", organization_id=org["id"])
    ben = make_contact(client, name="Ben", organization_id=org["id"])
    deal_a = make_deal(client, name="Deal A", organization_id=org["id"], contact_id=ana["id"])
    deal_b = make_deal(client, name="Deal B", organization_id=org["id"], contact_id=ana["id"])
    deal_c = make_deal(client, name="Deal C", organization_id=org["id"], contact_id=ben["id"])
    make_activity(client, contact_id=ana["id"])
    make_activity(client, contact_id=ana["id"])
    make_activity(client, contact_id=ben["id"])
    make_activity(client, deal_id=deal_a["id"])
    make_activity(client, deal_id=deal_a["id"])
    client.patch(f"/api/deals/{deal_a['id']}", json={"stage": "qualified"})
    return {
        "org": org,
        "ana": ana,
        "ben": ben,
        "deal_a": deal_a,
        "deal_b": deal_b,
        "deal_c": deal_c,
    }


@pytest.mark.parametrize(
    ("section", "make"),
    [("organizations", make_org), ("contacts", make_contact), ("deals", make_deal)],
)
def test_an_old_address_never_opens_a_newer_record(client, section, make):
    old = f"/api/{section}/{make(client, name='Old')['id']}"
    assert client.delete(old).status_code == 204
    newer = make(client, name="Newer")
    assert client.get(old).status_code == 404
    assert client.patch(old, json={"name": "Edited in an old tab"}).status_code == 404
    assert client.get(f"/api/{section}/{newer['id']}").json()["name"] == "Newer"


def test_an_old_activity_id_never_reaches_a_newer_activity(client):
    contact = make_contact(client)
    old = f"/api/activities/{make_activity(client, contact_id=contact['id'])['id']}"
    assert client.delete(old).status_code == 204
    make_activity(client, contact_id=contact["id"])
    assert client.delete(old).status_code == 404


def test_organization_delete_impact(client, linked):
    impact = client.get(f"/api/organizations/{linked['org']['id']}/delete-impact").json()
    assert impact == {"contacts": 2, "deals": 3}


def test_deleting_an_organization_keeps_its_contacts_and_deals(client, engine, linked):
    assert client.delete(f"/api/organizations/{linked['org']['id']}").status_code == 204
    assert _count(engine, contacts) == 2
    assert _count(engine, deals) == 3
    assert _count(engine, contacts, contacts.c.organization_id.is_not(None)) == 0
    assert _count(engine, deals, deals.c.organization_id.is_not(None)) == 0
    assert client.get(f"/api/contacts/{linked['ana']['id']}").json()["organization"] is None
    assert client.get(f"/api/deals/{linked['deal_a']['id']}").json()["organization"] is None
    # Activities and stage changes are untouched.
    assert _count(engine, activities) == 5
    assert _count(engine, stage_changes) == 1


def test_contact_delete_impact(client, linked):
    impact = client.get(f"/api/contacts/{linked['ana']['id']}/delete-impact").json()
    assert impact == {"activities": 2, "deals": 2}


def test_deleting_a_contact_deletes_its_activities_and_keeps_its_deals(client, engine, linked):
    assert client.delete(f"/api/contacts/{linked['ana']['id']}").status_code == 204
    assert _count(engine, activities, activities.c.contact_id == linked["ana"]["id"]) == 0
    assert _count(engine, activities) == 3  # Ben's one and Deal A's two
    assert _count(engine, deals) == 3
    for key in ("deal_a", "deal_b"):
        assert client.get(f"/api/deals/{linked[key]['id']}").json()["contact"] is None
    assert client.get(f"/api/deals/{linked['deal_c']['id']}").json()["contact"]["name"] == "Ben"


def test_deal_delete_impact(client, linked):
    impact = client.get(f"/api/deals/{linked['deal_a']['id']}/delete-impact").json()
    assert impact == {"activities": 2, "stage_changes": 1}


def test_deleting_a_deal_deletes_its_activities_and_stage_changes(client, engine, linked):
    assert client.delete(f"/api/deals/{linked['deal_a']['id']}").status_code == 204
    assert _count(engine, activities, activities.c.deal_id.is_not(None)) == 0
    assert _count(engine, stage_changes) == 0
    assert _count(engine, activities) == 3  # the contacts' activities stay
    assert _count(engine, contacts) == 2 and _count(engine, organizations) == 1


def test_deleting_an_activity_deletes_only_the_activity(client, engine, linked):
    activity = make_activity(client, contact_id=linked["ben"]["id"])
    assert client.delete(f"/api/activities/{activity['id']}").status_code == 204
    assert _count(engine, activities) == 5
    assert _count(engine, contacts) == 2


def test_deleting_a_deal_renumbers_its_column(client, linked):
    # Deal B and Deal C are in New, at positions 0 and 1 (Deal A moved to Qualified).
    client.delete(f"/api/deals/{linked['deal_b']['id']}")
    assert client.get(f"/api/deals/{linked['deal_c']['id']}").json()["position"] == 0


class _FailOnCall:
    """Wraps a SQLAlchemy statement builder and raises on the nth call, part way through a delete."""

    def __init__(self, real, fail_on):
        self.real, self.fail_on, self.calls = real, fail_on, 0

    def __call__(self, *args, **kwargs):
        self.calls += 1
        if self.calls == self.fail_on:
            raise RuntimeError("forced failure")
        return self.real(*args, **kwargs)


def _snapshot(engine):
    with engine.connect() as conn:
        return {
            table.name: sorted(tuple(row) for row in conn.execute(select(table)))
            for table in (organizations, contacts, deals, activities, stage_changes)
        }


@pytest.mark.parametrize(
    ("kind", "builder", "fail_on"),
    [
        # Organization: two link-clearing updates, then the delete. Fail after both updates.
        ("organization", "delete", 1),
        # Contact: delete its activities, clear deal links (fail here), delete the contact.
        ("contact", "update", 1),
        # Deal: delete activities, delete stage changes (fail here), delete the deal.
        ("deal", "delete", 2),
    ],
)
def test_a_failure_half_way_through_a_delete_changes_nothing(
    client, engine, linked, monkeypatch, kind, builder, fail_on
):
    before = _snapshot(engine)
    monkeypatch.setattr(records, builder, _FailOnCall(getattr(records, builder), fail_on))
    target = {"organization": linked["org"], "contact": linked["ana"], "deal": linked["deal_a"]}[
        kind
    ]
    delete_function = getattr(records, f"delete_{kind}")
    with pytest.raises(RuntimeError, match="forced failure"):
        delete_function(engine, JANE, target["id"])
    assert _snapshot(engine) == before
