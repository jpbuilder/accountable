"""Contacts through the API (R5, R7, decisions 5 and 15)."""

from tests.helpers import errors_by_field, make_contact, make_deal, make_org, names


def test_a_new_contact_is_a_lead(client):
    contact = make_contact(client)
    assert contact["status"] == "lead"


def test_create_with_every_field(client):
    org = make_org(client)
    contact = make_contact(
        client,
        name="Priya Shah",
        email="priya@northgate.example",
        phone="+44 113 496 0000",
        job_title="Operations director",
        organization_id=org["id"],
        status="qualified",
    )
    assert contact["organization"] == {"id": org["id"], "name": "Northgate Logistics"}
    assert contact["organization_name"] == "Northgate Logistics"
    assert contact["status"] == "qualified"
    assert contact["deals"] == []


def test_one_name_field(client):
    contact = make_contact(client, name="Mary Anne de la Cruz")
    assert contact["name"] == "Mary Anne de la Cruz"
    assert "first_name" not in contact


def test_detail_lists_the_deals(client):
    contact = make_contact(client)
    make_deal(client, name="Depot software", contact_id=contact["id"])
    detail = client.get(f"/api/contacts/{contact['id']}").json()
    assert names(detail["deals"]) == ["Depot software"]
    assert detail["organization"] is None


def test_a_missing_organization_is_a_422(client):
    errors = errors_by_field(
        client.post("/api/contacts", json={"name": "P", "organization_id": 999})
    )
    assert errors == {"organization_id": "This organization does not exist."}


def test_update_and_clear_the_organization(client):
    org = make_org(client)
    contact = make_contact(client, organization_id=org["id"])
    body = client.patch(
        f"/api/contacts/{contact['id']}", json={"organization_id": None, "status": "customer"}
    ).json()
    assert body["organization_id"] is None and body["organization"] is None
    assert body["status"] == "customer"


def test_update_refuses_a_null_status(client):
    contact = make_contact(client)
    assert "status" in errors_by_field(
        client.patch(f"/api/contacts/{contact['id']}", json={"status": None})
    )


def test_delete_and_404(client):
    contact = make_contact(client)
    assert client.delete(f"/api/contacts/{contact['id']}").status_code == 204
    response = client.get(f"/api/contacts/{contact['id']}")
    assert response.status_code == 404
    assert response.json() == {"detail": "Contact not found."}


def test_search_matches_name_email_and_organization(client):
    org = make_org(client, name="Kestrel Dental")
    make_contact(client, name="Owen Reyes", email="owen@tern.example")
    make_contact(client, name="Ana Diaz", email="ana@quayside.example", organization_id=org["id"])
    make_contact(client, name="Kim Lee", email="kim@lee.example")

    def search(q):
        return names(client.get("/api/contacts", params={"q": q}).json())

    assert search("owen") == ["Owen Reyes"]
    assert search("QUAYSIDE") == ["Ana Diaz"]
    assert search("kestrel") == ["Ana Diaz"]
    assert search("e") == ["Ana Diaz", "Kim Lee", "Owen Reyes"]


def test_status_filter(client):
    make_contact(client, name="Lead One")
    make_contact(client, name="Qualified One", status="qualified")
    make_contact(client, name="Customer One", status="customer")
    make_contact(client, name="Customer Two", status="customer")

    def filtered(status):
        return names(client.get("/api/contacts", params={"status": status}).json())

    assert filtered("lead") == ["Lead One"]
    assert filtered("qualified") == ["Qualified One"]
    assert filtered("customer") == ["Customer One", "Customer Two"]
    assert len(filtered("all")) == 4
    assert "status" in errors_by_field(client.get("/api/contacts", params={"status": "vip"}))


def test_filter_and_search_together(client):
    make_contact(client, name="Ana Lead")
    make_contact(client, name="Ana Customer", status="customer")
    rows = client.get("/api/contacts", params={"q": "ana", "status": "customer"}).json()
    assert names(rows) == ["Ana Customer"]


def test_sorts_by_name_by_default_and_by_each_column(client):
    org_b = make_org(client, name="Bravo Co")
    org_a = make_org(client, name="Alpha Co")
    make_contact(
        client, name="Zed", job_title="Buyer", status="customer", organization_id=org_a["id"]
    )
    make_contact(
        client,
        name="amy",
        job_title="",
        status="lead",
        organization_id=org_b["id"],
        email="z@x.example",
    )
    make_contact(
        client,
        name="Max",
        job_title="Analyst",
        status="qualified",
        email="a@x.example",
        phone="0123",
    )

    def order(sort=None, direction="asc"):
        params = {"order": direction}
        if sort:
            params["sort"] = sort
        return names(client.get("/api/contacts", params=params).json())

    assert order() == ["amy", "Max", "Zed"]
    assert order("name", "desc") == ["Zed", "Max", "amy"]
    assert order("organization") == ["Zed", "amy", "Max"]
    assert order("job_title") == ["Max", "Zed", "amy"]
    assert order("email") == ["Max", "amy", "Zed"]
    assert order("phone") == ["Max", "amy", "Zed"]
    assert order("status") == ["amy", "Max", "Zed"]
    assert order("status", "desc") == ["Zed", "Max", "amy"]
