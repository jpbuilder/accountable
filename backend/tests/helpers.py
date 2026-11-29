"""Small helpers that create records through the API."""

from __future__ import annotations


def make_org(client, name="Northgate Logistics", **fields):
    response = client.post("/api/organizations", json={"name": name, **fields})
    assert response.status_code == 201, response.text
    return response.json()


def make_contact(client, name="Priya Shah", **fields):
    response = client.post("/api/contacts", json={"name": name, **fields})
    assert response.status_code == 201, response.text
    return response.json()


def make_deal(client, name="Depot software", stage="new", value_cents=1_000_000, **fields):
    response = client.post(
        "/api/deals", json={"name": name, "stage": stage, "value_cents": value_cents, **fields}
    )
    assert response.status_code == 201, response.text
    return response.json()


def make_activity(client, description="Called about the quote", type="call", **fields):
    response = client.post(
        "/api/activities", json={"type": type, "description": description, **fields}
    )
    assert response.status_code == 201, response.text
    return response.json()


def errors_by_field(response) -> dict[str, str]:
    assert response.status_code == 422, response.text
    return {problem["field"]: problem["message"] for problem in response.json()["errors"]}


def names(rows) -> list[str]:
    return [row["name"] for row in rows]
