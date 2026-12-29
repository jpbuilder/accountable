"""What Alembic runs for every migration. db.migrate() starts it, and gives it the connection."""

from alembic import context

# Importing the tables module registers the CRM tables on the shared metadata.
from app.crm import tables  # noqa: F401
from app.db import metadata

context.configure(connection=context.config.attributes["connection"], target_metadata=metadata)
with context.begin_transaction():
    context.run_migrations()
