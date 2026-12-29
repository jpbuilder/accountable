"""The top bar's search (R31, criterion 12), and matching in the search boxes above the tables."""

from unittest.mock import Mock

import pytest

from app.crm.search import search
from tests.helpers import errors_by_field, make_contact, make_deal, make_org, names

NOTHING = {"results": [], "more": False}
MAKERS = {"organizations": make_org, "contacts": make_contact, "deals": make_deal}
each_kind = pytest.mark.parametrize("kind", list(MAKERS))


def find(client, q):
    response = client.get("/api/search", params={"q": q})
    assert response.status_code == 200, response.text
    return response.json()


def found(client, kind, q):
    return names(find(client, q)[kind]["results"])


def test_the_answer_has_three_groups(client):
    org = make_org(client, name="Marlow Print")
    contact = make_contact(client, name="Ana Marlow", organization_id=org["id"])
    alone = make_deal(client, name="Marlow brochure")
    linked = make_deal(client, name="Marlow signs", organization_id=org["id"])
    assert find(client, "marlow") == {
        "organizations": {"results": [{"id": org["id"], "name": "Marlow Print"}], "more": False},
        "contacts": {
            "results": [
                {"id": contact["id"], "name": "Ana Marlow", "organization_name": "Marlow Print"}
            ],
            "more": False,
        },
        "deals": {
            "results": [
                {"id": alone["id"], "name": "Marlow brochure", "organization_name": None},
                {"id": linked["id"], "name": "Marlow signs", "organization_name": "Marlow Print"},
            ],
            "more": False,
        },
    }


def test_a_group_with_no_match_is_empty(client):
    make_org(client, name="Marlow Print")
    answer = find(client, "print")
    assert len(answer["organizations"]["results"]) == 1
    assert (answer["contacts"], answer["deals"]) == (NOTHING, NOTHING)


@each_kind
@pytest.mark.parametrize(
    ("name", "text"),
    [
        ("Northgate Logistics", "gate log"),
        ("Northgate Logistics", "NORTHGATE"),
        ("Northgate Logistics", "  north  "),
        ("Élan Studio", "élan"),
        ("élan studio", "ÉLAN"),
        ("Café Zoë", "ZOË"),
        ("Łódź Freight", "łÓDŹ"),
        ("Жук и Ко", "жук"),
        # Σ at the end of the text is in the middle of the name.
        ("ΟΔΟΣΑ", "οδοΣ"),
        # Typed as they are, not as LIKE's own signs.
        ("Save 50% now", "50%"),
        ("Plan_B", "n_b"),
        ("North/South", "h/s"),
        (r"North\South", r"h\s"),
        ("O'Brien", "o'b"),
    ],
)
def test_part_of_a_name_in_any_case(client, kind, name, text):
    MAKERS[kind](client, name=name)
    assert found(client, kind, text) == [name]


@each_kind
@pytest.mark.parametrize(
    ("name", "text"),
    [("Élan", "elan"), ("Elan", "élan"), ("Save 50 now", "50%"), ("PlanXB", "n_b"), ("Any", "%")],
)
def test_what_does_not_match(client, kind, name, text):
    MAKERS[kind](client, name=name)
    assert found(client, kind, text) == []


@each_kind
def test_names_that_start_with_the_text_come_first(client, kind):
    for name in ("The Élan", "élan b", "An élan", "ÉLAN c", "Élan A"):
        MAKERS[kind](client, name=name)
    assert found(client, kind, "éLAN") == ["Élan A", "élan b", "ÉLAN c", "An élan", "The Élan"]


@each_kind
def test_records_with_the_same_name_keep_their_order(client, kind):
    ids = [MAKERS[kind](client, name="Same")["id"] for _ in range(3)]
    assert [row["id"] for row in find(client, "same")[kind]["results"]] == ids


@each_kind
def test_five_at_most_and_more_when_others_match(client, kind):
    for number in range(5):
        MAKERS[kind](client, name=f"In the north {number}")
    five = find(client, "north")[kind]
    assert (len(five["results"]), five["more"]) == (5, False)
    # The sixth starts with the text, so it takes the first place.
    MAKERS[kind](client, name="Northgate")
    six = find(client, "north")[kind]
    assert names(six["results"]) == ["Northgate", *(f"In the north {n}" for n in range(4))]
    assert six["more"] is True


def test_only_names_are_searched(client):
    org = make_org(client, name="Acme", industry="Zebra", website="zebra.example", notes="Zebra")
    make_contact(client, name="Ana", email="zebra@example.com", job_title="Zebra")
    make_org(client, name="Zebra Foods")
    make_contact(client, name="Ben", organization_id=org["id"])
    answer = find(client, "zebra")
    assert names(answer["organizations"]["results"]) == ["Zebra Foods"]
    assert (answer["contacts"], answer["deals"]) == (NOTHING, NOTHING)
    # Nor is the organization that a contact's result shows.
    assert find(client, "acme")["contacts"] == NOTHING


@pytest.mark.parametrize("params", [{}, {"q": ""}, {"q": " \t "}])
def test_empty_text_finds_nothing(client, params):
    make_org(client)
    answer = client.get("/api/search", params=params)
    assert answer.json() == {"organizations": NOTHING, "contacts": NOTHING, "deals": NOTHING}


def test_empty_text_makes_no_query():
    engine = Mock()
    search(engine, "  ")
    assert engine.mock_calls == []


def test_the_search_needs_a_sign_in(signed_out_client):
    assert signed_out_client.get("/api/search", params={"q": "a"}).status_code == 401


def test_a_null_character_is_refused(client):
    errors = errors_by_field(client.get("/api/search", params={"q": "a\0b"}))
    assert set(errors) == {"q"}


# The search boxes above the tables (R7) match in the same way.


@each_kind
def test_the_table_search_matches_accented_letters_in_any_case(client, kind):
    for name in ("Élan Studio", "Elan Studio"):
        MAKERS[kind](client, name=name)
    assert names(client.get(f"/api/{kind}", params={"q": "éLAN"}).json()) == ["Élan Studio"]


@pytest.mark.parametrize("kind", ["contacts", "deals"])
def test_the_table_search_matches_an_accented_organization(client, kind):
    org = make_org(client, name="ÉLAN")
    MAKERS[kind](client, name="Linked", organization_id=org["id"])
    assert names(client.get(f"/api/{kind}", params={"q": "élan"}).json()) == ["Linked"]


def test_an_organization_with_no_name_to_show_still_sorts(client):
    # The table sorts by lower(), which gets a null for a contact with no organization.
    org = make_org(client, name="Élan")
    make_contact(client, name="Apart")
    make_contact(client, name="Linked", organization_id=org["id"])
    rows = client.get("/api/contacts", params={"sort": "organization"}).json()
    assert names(rows) == ["Linked", "Apart"]
