"""The migrations (spec 4.3): a new file, and one from before them with its records kept."""

import sqlite3
from contextlib import closing, contextmanager

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory

from app.db import MIGRATIONS, make_engine, metadata, migrate

# What create_all made before the migrations, as SQLite kept it. It never changes: it stands for a
# file already on someone's computer.
OLD_SCHEMA = """
CREATE TABLE organizations (
    id INTEGER NOT NULL,
    name VARCHAR(200) NOT NULL,
    website VARCHAR(200) NOT NULL,
    industry VARCHAR(200) NOT NULL,
    notes TEXT NOT NULL,
    created_at VARCHAR(32) NOT NULL,
    updated_at VARCHAR(32) NOT NULL,
    PRIMARY KEY (id)
);

CREATE TABLE app_state (
    "key" VARCHAR(64) NOT NULL,
    value VARCHAR(200) NOT NULL,
    PRIMARY KEY ("key")
);

CREATE TABLE contacts (
    id INTEGER NOT NULL,
    name VARCHAR(200) NOT NULL,
    email VARCHAR(200) NOT NULL,
    phone VARCHAR(40) NOT NULL,
    job_title VARCHAR(200) NOT NULL,
    organization_id INTEGER,
    status VARCHAR(16) NOT NULL,
    created_at VARCHAR(32) NOT NULL,
    updated_at VARCHAR(32) NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(organization_id) REFERENCES organizations (id),
    CONSTRAINT contact_status CHECK (status IN ('lead', 'qualified', 'customer'))
);

CREATE INDEX ix_contacts_organization_id ON contacts (organization_id);

CREATE TABLE deals (
    id INTEGER NOT NULL,
    name VARCHAR(200) NOT NULL,
    organization_id INTEGER,
    contact_id INTEGER,
    stage VARCHAR(16) NOT NULL,
    value_cents INTEGER NOT NULL,
    probability INTEGER NOT NULL,
    close_date DATE NOT NULL,
    position INTEGER NOT NULL,
    created_at VARCHAR(32) NOT NULL,
    updated_at VARCHAR(32) NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(organization_id) REFERENCES organizations (id),
    FOREIGN KEY(contact_id) REFERENCES contacts (id),
    CONSTRAINT deal_stage CHECK (stage IN ('new', 'qualified', 'proposal', 'negotiation', 'won', 'lost')),
    CONSTRAINT deals_value_not_negative CHECK (value_cents >= 0),
    CONSTRAINT deals_probability_range CHECK (probability BETWEEN 0 AND 100),
    CONSTRAINT deals_position_not_negative CHECK (position >= 0)
);

CREATE INDEX ix_deals_contact_id ON deals (contact_id);

CREATE INDEX ix_deals_close_date ON deals (close_date);

CREATE INDEX ix_deals_stage_position ON deals (stage, position);

CREATE INDEX ix_deals_organization_id ON deals (organization_id);

CREATE TABLE activities (
    id INTEGER NOT NULL,
    type VARCHAR(16) NOT NULL,
    contact_id INTEGER,
    deal_id INTEGER,
    description VARCHAR(2000) NOT NULL,
    occurred_at VARCHAR(32) NOT NULL,
    follow_up_date DATE,
    is_done BOOLEAN NOT NULL,
    created_at VARCHAR(32) NOT NULL,
    updated_at VARCHAR(32) NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT activity_type CHECK (type IN ('note', 'call', 'email')),
    FOREIGN KEY(contact_id) REFERENCES contacts (id),
    FOREIGN KEY(deal_id) REFERENCES deals (id),
    CONSTRAINT activities_one_record CHECK (contact_id IS NOT NULL AND deal_id IS NULL OR contact_id IS NULL AND deal_id IS NOT NULL)
);

CREATE INDEX ix_activities_follow_up_date ON activities (follow_up_date);

CREATE INDEX ix_activities_deal_id ON activities (deal_id);

CREATE INDEX ix_activities_contact_id ON activities (contact_id);

CREATE TABLE stage_changes (
    id INTEGER NOT NULL,
    deal_id INTEGER NOT NULL,
    from_stage VARCHAR(16) NOT NULL,
    to_stage VARCHAR(16) NOT NULL,
    changed_at VARCHAR(32) NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(deal_id) REFERENCES deals (id),
    CONSTRAINT from_stage CHECK (from_stage IN ('new', 'qualified', 'proposal', 'negotiation', 'won', 'lost')),
    CONSTRAINT to_stage CHECK (to_stage IN ('new', 'qualified', 'proposal', 'negotiation', 'won', 'lost'))
);

CREATE INDEX ix_stage_changes_deal_id ON stage_changes (deal_id);
"""

NUMBERED = ("organizations", "contacts", "deals", "activities", "stage_changes")

NOW = "2026-11-23T09:00:00Z"
LATER = "2026-11-24T10:30:00Z"
OLD_RECORDS = {
    "organizations": [
        (
            1,
            "Northgate Logistics",
            "northgate.example",
            "Logistics",
            "Renews in April.",
            NOW,
            LATER,
        ),
        (4, "Café Zoë", "", "", "", NOW, NOW),
    ],
    "app_state": [("sample_data_loaded", "2026-11-23")],
    "contacts": [
        (
            2,
            "Priya Shah",
            "priya@northgate.example",
            "+1 555 0100",
            "Owner",
            1,
            "customer",
            NOW,
            NOW,
        ),
        (3, "Owen Reyes", "", "", "", None, "lead", NOW, LATER),
    ],
    "deals": [
        (5, "Depot software", 1, 2, "won", 1_250_050, 100, "2026-11-20", 0, NOW, LATER),
        (9, "Site survey", None, None, "new", 0, 10, "2026-12-01", 0, NOW, NOW),
    ],
    "activities": [
        (1, "call", 2, None, "Called about the quote", NOW, "2026-11-30", 0, NOW, NOW),
        (2, "note", None, 5, "Signed", LATER, None, 1, LATER, LATER),
    ],
    "stage_changes": [(1, 5, "negotiation", "won", LATER)],
}


@pytest.fixture
def old_file(tmp_path):
    """A file from before the migrations, with records in every table."""
    path = tmp_path / "old.db"
    with closing(sqlite3.connect(path)) as conn, conn:
        conn.executescript(OLD_SCHEMA)
        for table, rows in OLD_RECORDS.items():
            marks = ", ".join("?" * len(rows[0]))
            conn.executemany(f"INSERT INTO {table} VALUES ({marks})", rows)
    return path


def _run_migrate(path):
    engine = make_engine(path)
    try:
        migrate(engine)
    finally:
        engine.dispose()


def _records(path):
    """The records in the columns they had before, then what is in the columns added since."""
    old, added = {}, set()
    with closing(sqlite3.connect(path)) as conn:
        for table, rows in OLD_RECORDS.items():
            width = len(rows[0])
            found = conn.execute(f"SELECT * FROM {table} ORDER BY 1").fetchall()
            old[table] = [row[:width] for row in found]
            added.update(value for row in found for value in row[width:])
    return old, added


def _schema(path):
    """The definition of each table and index, without its quotes or the order of its lines."""
    with closing(sqlite3.connect(path)) as conn:
        found = conn.execute("SELECT name, sql FROM sqlite_master WHERE sql IS NOT NULL")
        return {
            name: sorted(
                line.strip().rstrip(",").rstrip() for line in sql.replace('"', "").splitlines()
            )
            for name, sql in found
        }


def _revisions(path):
    with closing(sqlite3.connect(path)) as conn:
        return conn.execute("SELECT version_num FROM alembic_version").fetchall()


def _latest_revision():
    return ScriptDirectory(str(MIGRATIONS)).get_current_head()


def _differences_from_the_tables(path):
    engine = make_engine(path)
    try:
        with engine.connect() as conn:
            return compare_metadata(MigrationContext.configure(conn), metadata)
    finally:
        engine.dispose()


@pytest.fixture
def only_the_first(monkeypatch):
    """Inside the returned context, migrate() stops after 0001."""
    real_upgrade = command.upgrade

    @contextmanager
    def limited():
        with monkeypatch.context() as patch:
            patch.setattr(command, "upgrade", lambda config, _: real_upgrade(config, "0001"))
            yield

    return limited


def test_the_first_migration_makes_the_tables_as_they_were(tmp_path, old_file, only_the_first):
    path = tmp_path / "new.db"
    with only_the_first():
        _run_migrate(path)
    made = _schema(path)
    del made["alembic_version"]
    assert made == _schema(old_file)


def test_a_new_file_gets_every_migration(tmp_path):
    path = tmp_path / "new.db"
    _run_migrate(path)
    assert _revisions(path) == [(_latest_revision(),)]
    assert _differences_from_the_tables(path) == []


def test_a_file_from_before_the_migrations_keeps_its_records(old_file):
    _run_migrate(old_file)
    # Nobody kept who added these, so the new columns are empty.
    assert _records(old_file) == (OLD_RECORDS, {None})
    assert _revisions(old_file) == [(_latest_revision(),)]
    assert _differences_from_the_tables(old_file) == []


def test_a_file_with_only_the_first_migration_gets_the_rest(old_file, only_the_first):
    with only_the_first():
        _run_migrate(old_file)
    assert _revisions(old_file) == [("0001",)]
    _run_migrate(old_file)
    assert _records(old_file) == (OLD_RECORDS, {None})
    assert _revisions(old_file) == [(_latest_revision(),)]


def test_an_old_file_is_marked_as_having_the_first_migration(old_file, monkeypatch):
    # Without the later migrations, what is left is the mark itself.
    monkeypatch.setattr(command, "upgrade", lambda config, revision: None)
    _run_migrate(old_file)
    assert _revisions(old_file) == [("0001",)]


def test_the_migrations_make_the_same_tables_as_the_app_describes(tmp_path, old_file):
    # compare_metadata doesn't look at checks, or at whether SQLite may use an id again.
    described = tmp_path / "described.db"
    engine = make_engine(described)
    metadata.create_all(engine)
    engine.dispose()
    _run_migrate(old_file)
    made = _schema(old_file)
    del made["alembic_version"]
    assert made == _schema(described)


@pytest.mark.parametrize("table", NUMBERED)
def test_an_old_file_never_uses_an_id_again(old_file, table):
    _run_migrate(old_file)
    with closing(sqlite3.connect(old_file)) as conn, conn:
        columns = [row[1] for row in conn.execute(f"PRAGMA table_info({table})")][1:]
        copy = f"INSERT INTO {table} ({', '.join(columns)}) SELECT {', '.join(columns)} FROM {table} LIMIT 1"
        last = conn.execute(f"SELECT max(id) FROM {table}").fetchone()[0]
        added = conn.execute(copy).lastrowid
        conn.execute(f"DELETE FROM {table} WHERE id = ?", (added,))
        assert (added, conn.execute(copy).lastrowid) == (last + 1, last + 2)


def test_running_it_again_changes_nothing(old_file):
    _run_migrate(old_file)
    before = old_file.read_bytes()
    _run_migrate(old_file)
    assert old_file.read_bytes() == before


def test_a_migration_that_fails_leaves_the_file_as_it_was(old_file):
    # A file with only some of the old tables isn't one the app made, so it isn't marked. The first
    # migration then makes one table before it meets one that exists.
    with closing(sqlite3.connect(old_file)) as conn, conn:
        conn.execute("DROP TABLE organizations")
    before = old_file.read_bytes()
    with pytest.raises(Exception, match="already exists"):
        _run_migrate(old_file)
    assert old_file.read_bytes() == before
