"""The board and its moves (R12 to R16, 4.10)."""

from datetime import timedelta

import pytest

from tests.helpers import make_contact, make_deal
from tests.tokens import JANE


def _column(board, stage):
    return next(column for column in board["columns"] if column["stage"] == stage)


def _names(board, stage):
    return [deal["name"] for deal in _column(board, stage)["deals"]]


def _positions(board, stage):
    return [deal["position"] for deal in _column(board, stage)["deals"]]


def _move(client, deal, stage, position):
    response = client.post(
        "/api/pipeline/move", json={"deal_id": deal["id"], "stage": stage, "position": position}
    )
    assert response.status_code == 200, response.text
    return response.json()


@pytest.fixture
def board_deals(client):
    """New: A, B, C. Qualified: D, E."""
    deals = {}
    for name in "ABC":
        deals[name] = make_deal(client, name=name, stage="new", value_cents=1_000_00)
    for name in "DE":
        deals[name] = make_deal(client, name=name, stage="qualified", value_cents=2_000_00)
    return deals


def test_six_columns_in_order(client):
    board = client.get("/api/pipeline").json()
    assert [column["stage"] for column in board["columns"]] == [
        "new",
        "qualified",
        "proposal",
        "negotiation",
        "won",
        "lost",
    ]
    assert all(column["deals"] == [] for column in board["columns"])
    assert board["open_totals"] == {"count": 0, "value_cents": 0, "expected_revenue_cents": 0}


def test_positions_run_from_zero_with_no_gaps(client, board_deals):
    board = client.get("/api/pipeline").json()
    assert _names(board, "new") == ["A", "B", "C"]
    assert _positions(board, "new") == [0, 1, 2]
    assert _positions(board, "qualified") == [0, 1]


@pytest.mark.parametrize(
    ("position", "expected"),
    [(0, ["C", "A", "B"]), (1, ["A", "C", "B"]), (2, ["A", "B", "C"])],
)
def test_a_move_within_a_column_changes_the_place(client, board_deals, position, expected):
    board = _move(client, board_deals["C"], "new", position)
    assert _names(board, "new") == expected
    assert _positions(board, "new") == [0, 1, 2]


def test_a_move_within_a_column_keeps_the_probability_and_adds_no_entry(client, board_deals):
    client.patch(f"/api/deals/{board_deals['A']['id']}", json={"probability": 42})
    board = _move(client, board_deals["A"], "new", 2)
    moved = _column(board, "new")["deals"][2]
    assert moved["name"] == "A" and moved["probability"] == 42
    assert client.get(f"/api/deals/{board_deals['A']['id']}/timeline").json() == []


def test_a_move_across_columns_sets_the_probability(client, board_deals):
    client.patch(f"/api/deals/{board_deals['A']['id']}", json={"probability": 42})
    board = _move(client, board_deals["A"], "qualified", 1)
    assert _names(board, "qualified") == ["D", "A", "E"]
    assert _names(board, "new") == ["B", "C"]
    assert _positions(board, "new") == [0, 1]
    assert _positions(board, "qualified") == [0, 1, 2]
    assert _column(board, "qualified")["deals"][1]["probability"] == 25


def test_a_position_past_the_end_is_clamped(client, board_deals):
    board = _move(client, board_deals["A"], "qualified", 99)
    assert _names(board, "qualified") == ["D", "E", "A"]
    assert _positions(board, "qualified") == [0, 1, 2]
    board = _move(client, board_deals["B"], "qualified", -5)
    assert _names(board, "qualified")[0] == "B"


def test_a_move_into_an_empty_column(client, board_deals):
    board = _move(client, board_deals["B"], "proposal", 3)
    assert _names(board, "proposal") == ["B"]
    assert _positions(board, "proposal") == [0]


def test_a_deal_added_to_a_column_starts_at_its_stage_at_the_bottom(client, board_deals):
    added = make_deal(client, name="Added", stage="qualified")
    assert added["stage"] == "qualified" and added["probability"] == 25
    board = client.get("/api/pipeline").json()
    assert _names(board, "qualified") == ["D", "E", "Added"]
    assert _positions(board, "qualified") == [0, 1, 2]


def test_totals_count_open_deals_only(client):
    make_deal(client, name="N", stage="new", value_cents=10_000_00)  # expected 1,000.00
    make_deal(client, name="P", stage="proposal", value_cents=3_333)  # expected 16.665 -> 16.67
    make_deal(client, name="W", stage="won", value_cents=50_000_00)
    make_deal(client, name="L", stage="lost", value_cents=7_000_00)
    board = client.get("/api/pipeline").json()
    assert board["open_totals"] == {
        "count": 2,
        "value_cents": 10_033_33,
        "expected_revenue_cents": 1_000_00 + 1_667,
    }
    assert _column(board, "proposal")["totals"] == {
        "count": 1,
        "value_cents": 3_333,
        "expected_revenue_cents": 1_667,
    }
    assert _column(board, "won")["totals"] == {
        "count": 1,
        "value_cents": 50_000_00,
        "expected_revenue_cents": 50_000_00,
    }
    assert _column(board, "lost")["totals"]["expected_revenue_cents"] == 0


def test_totals_change_after_a_move(client, board_deals):
    before = client.get("/api/pipeline").json()
    board = _move(client, board_deals["A"], "won", 0)
    assert board["open_totals"]["count"] == before["open_totals"]["count"] - 1
    assert board["open_totals"]["value_cents"] == before["open_totals"]["value_cents"] - 1_000_00
    assert _column(board, "won")["totals"]["value_cents"] == 1_000_00


def test_a_move_across_columns_adds_a_stage_change_entry(client, board_deals):
    _move(client, board_deals["A"], "proposal", 0)
    entries = client.get(f"/api/deals/{board_deals['A']['id']}/timeline").json()
    assert [(e["kind"], e["from_stage"], e["to_stage"]) for e in entries] == [
        ("stage_change", "new", "proposal")
    ]


def test_a_move_to_won_or_lost_sets_the_close_date(client, board_deals, today):
    board = _move(client, board_deals["A"], "won", 0)
    assert _column(board, "won")["deals"][0]["close_date"] == today.isoformat()
    board = _move(client, board_deals["B"], "lost", 0)
    assert _column(board, "lost")["deals"][0]["close_date"] == today.isoformat()


def test_a_move_to_an_open_stage_keeps_the_close_date(client, board_deals):
    board = _move(client, board_deals["A"], "proposal", 0)
    assert _column(board, "proposal")["deals"][0]["close_date"] == board_deals["A"]["close_date"]


def test_a_move_to_won_promotes_the_contact(client):
    contact = make_contact(client, status="qualified")
    deal = make_deal(client, contact_id=contact["id"], stage="negotiation")
    _move(client, deal, "won", 0)
    assert client.get(f"/api/contacts/{contact['id']}").json()["status"] == "customer"


def test_a_move_to_lost_does_not_promote(client):
    contact = make_contact(client)
    deal = make_deal(client, contact_id=contact["id"], stage="negotiation")
    _move(client, deal, "lost", 0)
    assert client.get(f"/api/contacts/{contact['id']}").json()["status"] == "lead"


def test_cards_show_the_late_marker(client, today):
    make_deal(
        client, name="Late", stage="proposal", close_date=(today - timedelta(days=9)).isoformat()
    )
    board = client.get("/api/pipeline").json()
    card = _column(board, "proposal")["deals"][0]
    assert card["is_late"] is True and card["days_late"] == 9


def test_moving_a_missing_deal_is_a_404(client):
    response = client.post(
        "/api/pipeline/move", json={"deal_id": 99, "stage": "new", "position": 0}
    )
    assert response.status_code == 404


def test_a_bad_stage_is_a_422(client, board_deals):
    response = client.post(
        "/api/pipeline/move",
        json={"deal_id": board_deals["A"]["id"], "stage": "maybe", "position": 0},
    )
    assert response.status_code == 422


def test_two_moves_in_a_row(client, board_deals):
    _move(client, board_deals["A"], "qualified", 0)
    board = _move(client, board_deals["A"], "qualified", 2)
    assert _names(board, "qualified") == ["D", "E", "A"]
    entries = client.get(f"/api/deals/{board_deals['A']['id']}/timeline").json()
    assert len(entries) == 1


def test_two_moves_at_the_same_moment_keep_every_column_in_order(
    client, engine, today, monkeypatch
):
    # Writes take turns (db.write_transaction), so a second move reads the board only after the
    # first has saved. Here the first move pauses after reading a column, and the second starts.
    import threading

    from app.crm import pipeline, records
    from app.crm.schemas import PipelineMove

    first, _second, third = (
        make_deal(client, name=name)["id"] for name in ("First", "Second", "Third")
    )
    make_deal(client, name="Qualified one", stage="qualified")

    paused = threading.Event()
    release = threading.Event()
    real_column_ids = records.column_ids

    def column_ids(conn, stage, **kwargs):
        ids = real_column_ids(conn, stage, **kwargs)
        if threading.current_thread().name == "move-1" and not paused.is_set():
            paused.set()
            release.wait(5)
        return ids

    monkeypatch.setattr(records, "column_ids", column_ids)
    errors = []

    def move(deal_id, stage, position):
        try:
            pipeline.move_deal(
                engine, JANE, PipelineMove(deal_id=deal_id, stage=stage, position=position), today
            )
        except Exception as error:  # noqa: BLE001 - reported below
            errors.append(error)

    one = threading.Thread(target=move, args=(first, "qualified", 0), name="move-1")
    two = threading.Thread(target=move, args=(third, "new", 0), name="move-2")
    one.start()
    assert paused.wait(5)
    two.start()
    two.join(0.3)  # without turns, the second move would read the half-done board now
    release.set()
    one.join(5)
    two.join(5)
    assert errors == []

    board = client.get("/api/pipeline").json()
    assert _names(board, "new") == ["Third", "Second"]
    assert _positions(board, "new") == [0, 1]
    assert _names(board, "qualified") == ["First", "Qualified one"]
    assert _positions(board, "qualified") == [0, 1]
