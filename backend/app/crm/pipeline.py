"""The board, card moves and adding a deal to a column (R15, R16, 4.10).

A deal is added to a column through POST /api/deals with the column's stage: `records.insert_deal`
puts it at the bottom of that column, so the board and the Deals page share one path.
"""

from __future__ import annotations

from datetime import date

from sqlalchemy import Engine, update

from app.auth import Person
from app.crm import records, rules
from app.crm.people import write_as
from app.crm.records import NotFound
from app.crm.schemas import PipelineMove
from app.crm.tables import deals
from app.db import utc_timestamp


def _totals(rows: list[dict]) -> dict:
    return {
        "count": len(rows),
        "value_cents": sum(row["value_cents"] for row in rows),
        "expected_revenue_cents": sum(row["expected_revenue_cents"] for row in rows),
    }


def get_board(engine: Engine, today: date) -> dict:
    """Six columns in stage order, each with its deals in order and its totals (R16)."""
    query = records.deal_select().order_by(deals.c.position, deals.c.id)
    by_stage: dict[str, list[dict]] = {stage: [] for stage in rules.STAGE_ORDER}
    with engine.connect() as conn:
        for row in conn.execute(query).mappings():
            by_stage[row["stage"]].append(records.deal_row(row, today))
    columns = [
        {"stage": stage, "totals": _totals(by_stage[stage]), "deals": by_stage[stage]}
        for stage in rules.STAGE_ORDER
    ]
    open_rows = [row for stage in rules.OPEN_STAGES for row in by_stage[stage]]
    return {"columns": columns, "open_totals": _totals(open_rows)}


def move_deal(engine: Engine, person: Person, move: PipelineMove, today: date) -> None:
    """Move a card to a stage and a place, in one transaction (4.10).

    Across columns the stage rules apply (R12 to R14). Within a column only the place changes, which
    counts as a change by nobody (R27).
    """
    with write_as(engine, person) as conn:
        deal = (
            conn.execute(records.deal_select().where(deals.c.id == move.deal_id)).mappings().first()
        )
        if deal is None:
            raise NotFound("Deal not found.")
        old_stage = deal["stage"]
        values: dict = {}
        if move.stage != old_stage:
            values = records.apply_stage_change(conn, person, deal, move.stage, today)

        old_column = records.column_ids(conn, old_stage, exclude_deal_id=deal["id"])
        target = old_column if move.stage == old_stage else records.column_ids(conn, move.stage)
        target.insert(rules.clamp_position(move.position, len(target)), deal["id"])

        if values:
            conn.execute(
                update(deals)
                .where(deals.c.id == deal["id"])
                .values(**values, updated_at=utc_timestamp(), updated_by=person.id)
            )
        if move.stage != old_stage:
            records.renumber_column(conn, old_column)
        records.renumber_column(conn, target)
