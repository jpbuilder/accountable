"""The reset command (R19, decision 12)."""

import io
import os
import subprocess
import sys
from pathlib import Path

from sqlalchemy import func, select

from app.crm import seed
from app.crm.tables import app_state, deals, organizations
from app.db import make_engine
from tests.conftest import make_client
from tests.helpers import make_org

BACKEND = Path(__file__).resolve().parents[1]


def _count(db_path, table):
    engine = make_engine(db_path)
    try:
        with engine.connect() as conn:
            return conn.execute(select(func.count()).select_from(table)).scalar_one()
    finally:
        engine.dispose()


def test_reset_replaces_all_data(db_path, today):
    with make_client(today, load_sample_data=True) as client:
        make_org(client, name="Not sample data")
        client.delete("/api/deals/1")
    assert _count(db_path, organizations) == 21
    assert seed.main(["--yes"], stdout=io.StringIO()) == 0
    assert _count(db_path, organizations) == 20
    assert _count(db_path, deals) == 60
    assert _count(db_path, app_state) == 1
    with make_client(today, load_sample_data=True) as client:
        names = [o["name"] for o in client.get("/api/organizations").json()]
        assert "Not sample data" not in names
        assert client.get("/api/deals/1").status_code == 200


def test_reset_works_on_a_new_database(db_path):
    assert not db_path.exists()
    assert seed.main(["--yes"], stdout=io.StringIO()) == 0
    assert _count(db_path, deals) == 60


def test_without_yes_the_reset_asks_first(db_path, today):
    with make_client(today, load_sample_data=True) as client:
        make_org(client, name="Keep me")
    out = io.StringIO()
    assert seed.main([], stdin=io.StringIO("no\n"), stdout=out) == 1
    assert "Type yes to continue" in out.getvalue()
    assert "Nothing changed" in out.getvalue()
    assert _count(db_path, organizations) == 21
    # An empty answer, or no answer at all, is a no too.
    assert seed.main([], stdin=io.StringIO(""), stdout=io.StringIO()) == 1
    assert _count(db_path, organizations) == 21


def test_answering_yes_resets(db_path, today):
    with make_client(today, load_sample_data=True) as client:
        make_org(client, name="Gone after the reset")
    assert seed.main([], stdin=io.StringIO("yes\n"), stdout=io.StringIO()) == 0
    assert _count(db_path, organizations) == 20


def test_the_large_profile(db_path):
    assert seed.main(["--yes", "--profile", "large"], stdout=io.StringIO()) == 0
    assert _count(db_path, deals) == 500


def test_the_command_line(db_path):
    """The same module `npm run seed` runs, as a separate process."""
    env = {**os.environ, "ACCOUNTABLE_DB_PATH": str(db_path)}
    refused = subprocess.run(
        [sys.executable, "-m", "app.crm.seed"],
        cwd=BACKEND,
        env=env,
        input="n\n",
        capture_output=True,
        # Refusing exits with 1, which this test checks, so a non-zero exit must not raise.
        check=False,
        text=True,
    )
    assert refused.returncode == 1
    assert not db_path.exists() or _count(db_path, deals) == 0
    done = subprocess.run(
        [sys.executable, "-m", "app.crm.seed", "--yes"],
        cwd=BACKEND,
        env=env,
        capture_output=True,
        text=True,
        # Checked below instead, so a failure shows the command's stderr.
        check=False,
    )
    assert done.returncode == 0, done.stderr
    assert "Reset done" in done.stdout
    assert _count(db_path, deals) == 60


def test_a_time_zone_that_cannot_be_used_stops_the_reset(db_path, monkeypatch):
    monkeypatch.setenv("ACCOUNTABLE_TIMEZONE", "Mars/Base")
    out = io.StringIO()
    assert seed.main(["--yes"], stdout=out) == 1
    assert "ACCOUNTABLE_TIMEZONE" in out.getvalue()
    assert not db_path.exists()
