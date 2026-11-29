"""Organizations through the API (R4, R7)."""

from tests.helpers import errors_by_field, make_contact, make_deal, make_org, names


def test_create_and_read(client):
    org = make_org(
        client, website="northgate.example", industry="Logistics", notes="Depot in Leeds"
    )
    assert org["id"] > 0
    assert org["contacts_count"] == 0 and org["deals_count"] == 0
    detail = client.get(f"/api/organizations/{org['id']}").json()
    assert detail["name"] == "Northgate Logistics"
    assert detail["website"] == "northgate.example"
    assert detail["industry"] == "Logistics"
    assert detail["notes"] == "Depot in Leeds"
    assert detail["contacts"] == [] and detail["deals"] == []
    assert detail["created_at"].endswith("Z")


def test_optional_fields_default_to_empty(client):
    org = make_org(client)
    assert (org["website"], org["industry"], org["notes"]) == ("", "", "")


def test_detail_lists_contacts_and_deals(client):
    org = make_org(client)
    make_contact(client, name="Owen Reyes", organization_id=org["id"])
    make_contact(client, name="Ana Diaz", organization_id=org["id"])
    make_contact(client, name="Not here")
    make_deal(client, name="Depot software", organization_id=org["id"])
    detail = client.get(f"/api/organizations/{org['id']}").json()
    assert names(detail["contacts"]) == ["Ana Diaz", "Owen Reyes"]
    assert names(detail["deals"]) == ["Depot software"]
    assert detail["contacts_count"] == 2 and detail["deals_count"] == 1


def test_update_changes_some_fields(client):
    org = make_org(client, industry="Logistics")
    response = client.patch(f"/api/organizations/{org['id']}", json={"website": "  ng.example "})
    assert response.status_code == 200
    body = response.json()
    assert body["website"] == "ng.example"
    assert body["industry"] == "Logistics"
    assert body["name"] == "Northgate Logistics"


def test_update_refuses_an_empty_name(client):
    org = make_org(client)
    assert errors_by_field(client.patch(f"/api/organizations/{org['id']}", json={"name": " "})) == {
        "name": "Enter a name."
    }
    assert errors_by_field(
        client.patch(f"/api/organizations/{org['id']}", json={"name": None})
    ) == {"name": "Enter a name."}


def test_delete(client):
    org = make_org(client)
    assert client.delete(f"/api/organizations/{org['id']}").status_code == 204
    assert client.get(f"/api/organizations/{org['id']}").status_code == 404


def test_404_body(client):
    for method in ("get", "patch", "delete"):
        kwargs = {"json": {"name": "x"}} if method == "patch" else {}
        response = getattr(client, method)("/api/organizations/999", **kwargs)
        assert response.status_code == 404
        assert response.json() == {"detail": "Organization not found."}
    assert client.get("/api/organizations/999/delete-impact").status_code == 404


def test_list_sorts_by_name_by_default(client):
    for name in ["tern Software", "Alder & Vine Studio", "Marlow Print Co"]:
        make_org(client, name=name)
    assert names(client.get("/api/organizations").json()) == [
        "Alder & Vine Studio",
        "Marlow Print Co",
        "tern Software",
    ]


def test_search_matches_the_name(client):
    make_org(client, name="Northgate Logistics", industry="Software")
    make_org(client, name="Summit Freight", notes="northgate partner")
    rows = client.get("/api/organizations", params={"q": "NORTH"}).json()
    assert names(rows) == ["Northgate Logistics"]
    assert client.get("/api/organizations", params={"q": "zzz"}).json() == []


def test_search_treats_wildcards_as_text(client):
    make_org(client, name="100% Juice")
    make_org(client, name="1000 Juices")
    assert names(client.get("/api/organizations", params={"q": "100%"}).json()) == ["100% Juice"]


def test_sort_by_each_column_and_reverse(client):
    a = make_org(client, name="Alpha", industry="Retail", website="b.example")
    b = make_org(client, name="Bravo", industry="Healthcare", website="")
    c = make_org(client, name="Charlie", industry="", website="a.example")
    for _ in range(3):
        make_contact(client, organization_id=b["id"])
    make_contact(client, organization_id=a["id"])
    for _ in range(2):
        make_deal(client, organization_id=c["id"])

    def order(sort, direction="asc"):
        return names(
            client.get("/api/organizations", params={"sort": sort, "order": direction}).json()
        )

    assert order("name", "desc") == ["Charlie", "Bravo", "Alpha"]
    # Empty values sort last both ways.
    assert order("industry") == ["Bravo", "Alpha", "Charlie"]
    assert order("industry", "desc") == ["Alpha", "Bravo", "Charlie"]
    assert order("website") == ["Charlie", "Alpha", "Bravo"]
    assert order("contacts") == ["Charlie", "Alpha", "Bravo"]
    assert order("contacts", "desc") == ["Bravo", "Alpha", "Charlie"]
    assert order("deals", "desc") == ["Charlie", "Alpha", "Bravo"]


def test_list_rows_have_counts(client):
    org = make_org(client)
    make_contact(client, organization_id=org["id"])
    make_deal(client, organization_id=org["id"])
    make_deal(client, organization_id=org["id"])
    row = client.get("/api/organizations").json()[0]
    assert (row["contacts_count"], row["deals_count"]) == (1, 2)


def test_bad_sort_is_a_422(client):
    assert "sort" in errors_by_field(client.get("/api/organizations", params={"sort": "colour"}))
    assert "order" in errors_by_field(client.get("/api/organizations", params={"order": "up"}))
