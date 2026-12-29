"""People, who added and last changed each record, and deal values too large for a 32-bit integer."""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"


def upgrade() -> None:
    op.create_table(
        "people",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("email", sa.Text, nullable=False),
        sa.Column("name", sa.Text, nullable=False),
    )
    for table in ("organizations", "contacts", "deals", "activities"):
        # Empty for the records already there: nobody kept who added them.
        op.add_column(table, sa.Column("created_by", sa.String(64)))
        op.add_column(table, sa.Column("updated_by", sa.String(64)))
    # SQLite's integers already hold 64 bits, and changing one there would rebuild the whole table.
    if op.get_context().dialect.name == "postgresql":
        op.alter_column("deals", "value_cents", existing_type=sa.Integer, type_=sa.BigInteger)
