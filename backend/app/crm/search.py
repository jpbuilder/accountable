"""The search in the top bar (R31): organizations, contacts and deals by part of their name."""

from __future__ import annotations

from typing import Any

from sqlalchemy import Connection, Engine, Select, Table, case, func, select

from app.crm.tables import contacts, deals, organizations

MOST_RESULTS = 5


def search(engine: Engine, q: str) -> dict[str, dict[str, Any]]:
    """Up to five of each kind, and whether there are more. Blank text finds nothing."""
    q = q.strip()
    if not q:
        return {
            kind: {"results": [], "more": False} for kind in ("organizations", "contacts", "deals")
        }
    with engine.connect() as conn:
        return {
            "organizations": _matches(
                conn, select(organizations.c.id, organizations.c.name), organizations, q
            ),
            "contacts": _matches(conn, _with_organization(contacts), contacts, q),
            "deals": _matches(conn, _with_organization(deals), deals, q),
        }


def _with_organization(table: Table) -> Select:
    return select(
        table.c.id, table.c.name, organizations.c.name.label("organization_name")
    ).select_from(table.outerjoin(organizations, table.c.organization_id == organizations.c.id))


def _matches(conn: Connection, query: Select, table: Table, q: str) -> dict[str, Any]:
    name = table.c.name
    starts_with_it = name.istartswith(q, autoescape=True)
    query = (
        query.where(name.icontains(q, autoescape=True))
        .order_by(case((starts_with_it, 0), else_=1), func.lower(name), table.c.id)
        # One more than is shown, which tells whether there are others.
        .limit(MOST_RESULTS + 1)
    )
    rows = [dict(row) for row in conn.execute(query).mappings()]
    return {"results": rows[:MOST_RESULTS], "more": len(rows) > MOST_RESULTS}
