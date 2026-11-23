"""Each row of the validation table in spec 4.6, checked through the API."""

from datetime import UTC, datetime, timedelta

import pytest

from tests.helpers import errors_by_field, make_contact, make_deal, make_org


def test_names_are_trimmed(client):
    org = make_org(client, name="   Tern Software  ")
    assert org["name"] == "Tern Software"


@pytest.mark.parametrize("path", ["/api/organizations", "/api/contacts"])
def test_a_name_of_only_spaces_is_refused(client, path):
    errors = errors_by_field(client.post(path, json={"name": "    "}))
    assert errors == {"name": "Enter a name."}


def test_a_missing_name_is_refused(client):
    errors = errors_by_field(client.post("/api/organizations", json={}))
    assert "name" in errors


def test_name_length_limit(client):
    assert client.post("/api/organizations", json={"name": "a" * 200}).status_code == 201
    errors = errors_by_field(client.post("/api/organizations", json={"name": "a" * 201}))
    assert errors == {"name": "Use 200 characters or fewer."}


def test_a_trimmed_name_counts_its_length_after_trimming(client):
    assert client.post("/api/organizations", json={"name": "  " + "a" * 200 + "  "}).status_code == 201


@pytest.mark.parametrize(("field", "limit"), [("website", 200), ("industry", 200), ("notes", 5000)])
def test_organization_field_limits(client, field, limit):
    ok = client.post("/api/organizations", json={"name": "Org", field: "x" * limit})
    assert ok.status_code == 201
    errors = errors_by_field(client.post("/api/organizations", json={"name": "Org", field: "x" * (limit + 1)}))
    assert field in errors


@pytest.mark.parametrize(("field", "limit"), [("job_title", 200), ("phone", 40)])
def test_contact_field_limits(client, field, limit):
    assert client.post("/api/contacts", json={"name": "P", field: "1" * limit}).status_code == 201
    errors = errors_by_field(client.post("/api/contacts", json={"name": "P", field: "1" * (limit + 1)}))
    assert field in errors


@pytest.mark.parametrize("email", ["priya@northgate.example", "a@b", "first.last+crm@mail.example.org"])
def test_good_email_shapes(client, email):
    assert make_contact(client, email=email)["email"] == email


@pytest.mark.parametrize("email", ["priya", "@northgate.example", "priya@", "a@b@c", "pri ya@x.example"])
def test_bad_email_shapes(client, email):
    errors = errors_by_field(client.post("/api/contacts", json={"name": "P", "email": email}))
    assert errors["email"].startswith("Enter an email address")


def test_email_length_limit(client):
    email = "a" * 190 + "@example.com"  # 202 characters
    errors = errors_by_field(client.post("/api/contacts", json={"name": "P", "email": email}))
    assert errors == {"email": "Use 200 characters or fewer."}


def test_an_empty_email_is_allowed(client):
    assert make_contact(client, email="")["email"] == ""


@pytest.mark.parametrize("value_cents", [0, 1, 1_250_050, 10_000_000_000])
def test_value_range_accepts(client, value_cents):
    assert make_deal(client, value_cents=value_cents)["value_cents"] == value_cents


@pytest.mark.parametrize("value_cents", [-1, 10_000_000_001])
def test_value_range_refuses(client, value_cents):
    errors = errors_by_field(
        client.post("/api/deals", json={"name": "D", "stage": "new", "value_cents": value_cents})
    )
    assert errors == {"value_cents": "Enter a value from $0 to $100,000,000."}


def test_value_must_be_whole_cents(client):
    # At most two decimal places in dollars means a whole number of cents.
    errors = errors_by_field(
        client.post("/api/deals", json={"name": "D", "stage": "new", "value_cents": 1250.5})
    )
    assert "value_cents" in errors


@pytest.mark.parametrize("probability", [0, 50, 100])
def test_probability_accepts_0_to_100(client, probability):
    assert make_deal(client, probability=probability)["probability"] == probability


@pytest.mark.parametrize("probability", [-1, 101, 12.5, "50"])
def test_probability_refuses_others(client, probability):
    errors = errors_by_field(
        client.post(
            "/api/deals", json={"name": "D", "stage": "new", "value_cents": 1, "probability": probability}
        )
    )
    assert "probability" in errors


@pytest.mark.parametrize("close_date", ["2026-02-30", "2026-13-01", "23 Nov 2026", ""])
def test_close_date_must_be_a_real_date(client, close_date):
    errors = errors_by_field(
        client.post(
            "/api/deals", json={"name": "D", "stage": "new", "value_cents": 1, "close_date": close_date}
        )
    )
    assert "close_date" in errors


def test_a_leap_day_is_a_real_date(client):
    assert make_deal(client, close_date="2028-02-29")["close_date"] == "2028-02-29"


def test_follow_up_date_must_be_a_real_date(client):
    contact = make_contact(client)
    errors = errors_by_field(
        client.post(
            "/api/activities",
            json={"type": "note", "contact_id": contact["id"], "description": "x", "follow_up_date": "2026-04-31"},
        )
    )
    assert "follow_up_date" in errors


def test_activity_time_cannot_be_later_than_now(client):
    contact = make_contact(client)
    later = (datetime.now(UTC) + timedelta(hours=2)).isoformat()
    errors = errors_by_field(
        client.post(
            "/api/activities",
            json={"type": "note", "contact_id": contact["id"], "description": "x", "occurred_at": later},
        )
    )
    assert errors == {"occurred_at": "The date and time cannot be later than now."}


def test_activity_time_in_the_past_is_fine(client):
    contact = make_contact(client)
    earlier = (datetime.now(UTC) - timedelta(days=3)).replace(microsecond=0)
    response = client.post(
        "/api/activities",
        json={"type": "note", "contact_id": contact["id"], "description": "x", "occurred_at": earlier.isoformat()},
    )
    assert response.status_code == 201
    assert response.json()["occurred_at"] == earlier.strftime("%Y-%m-%dT%H:%M:%SZ")


def test_activity_description_is_required_and_limited(client):
    contact = make_contact(client)
    base = {"type": "note", "contact_id": contact["id"]}
    assert errors_by_field(client.post("/api/activities", json={**base, "description": "   "})) == {
        "description": "Enter a description."
    }
    assert "description" in errors_by_field(
        client.post("/api/activities", json={**base, "description": "x" * 2001})
    )
    assert client.post("/api/activities", json={**base, "description": "x" * 2000}).status_code == 201


def test_stage_status_and_type_take_listed_values_only(client):
    assert "stage" in errors_by_field(
        client.post("/api/deals", json={"name": "D", "stage": "maybe", "value_cents": 1})
    )
    assert "status" in errors_by_field(client.post("/api/contacts", json={"name": "P", "status": "vip"}))
    contact = make_contact(client)
    assert "type" in errors_by_field(
        client.post("/api/activities", json={"type": "meeting", "contact_id": contact["id"], "description": "x"})
    )


def test_unknown_fields_are_refused(client):
    assert "colour" in errors_by_field(client.post("/api/organizations", json={"name": "O", "colour": "red"}))


def test_a_422_lists_every_problem_with_its_field(client):
    response = client.post(
        "/api/deals", json={"name": " ", "stage": "maybe", "value_cents": -5, "probability": 300}
    )
    errors = errors_by_field(response)
    assert set(errors) == {"name", "stage", "value_cents", "probability"}
    assert response.json()["detail"] == "Some values are not valid."
