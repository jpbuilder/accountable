"""An id is never used again, so an old address can't open a newer record.

SQLite gives a new record the highest id plus one, so deleting the newest record freed its id. It
can only be told not to by building each table again. Postgres never uses an id again anyway.
"""

from alembic import op

revision = "0003"
down_revision = "0002"


def upgrade() -> None:
    if op.get_context().dialect.name != "sqlite":
        return
    # SQLite doesn't enforce the links here (db.make_engine), so the ones to a table stay as they
    # are while it is built again.
    for table in ("organizations", "contacts", "deals", "activities", "stage_changes"):
        with op.batch_alter_table(
            table, recreate="always", table_kwargs={"sqlite_autoincrement": True}
        ):
            pass
