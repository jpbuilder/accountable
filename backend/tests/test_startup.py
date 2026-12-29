"""Startup (R3, R18, R30, 4.10): sample data loads once, data survives restarts and second instances."""

from datetime import date, timedelta
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import delete, func, select

from app.crm.tables import activities, contacts, deals, organizations, stage_changes
from tests.conftest import app_of, engine_of, make_client
from tests.helpers import make_org
from tests.tokens import make_settings


def _counts(client):
    return {
        "organizations": len(client.get("/api/organizations").json()),
        "contacts": len(client.get("/api/contacts").json()),
        "deals": len(client.get("/api/deals").json()),
    }


def test_an_empty_database_loads_the_sample_data(db_path, today):
    with make_client(today, load_sample_data=True) as client:
        assert _counts(client) == {"organizations": 20, "contacts": 55, "deals": 60}
        dashboard = client.get("/api/dashboard").json()
        assert len(dashboard["follow_ups"]) == 10
        assert len(dashboard["recent"]) == 10


def test_a_restart_keeps_the_data_and_does_not_load_it_again(db_path, today):
    with make_client(today, load_sample_data=True) as client:
        make_org(client, name="Added before the restart")
        client.patch("/api/deals/1", json={"name": "Renamed before the restart"})
    with make_client(today, load_sample_data=True) as client:
        assert _counts(client) == {"organizations": 21, "contacts": 55, "deals": 60}
        assert client.get("/api/deals/1").json()["name"] == "Renamed before the restart"
        assert "Added before the restart" in [
            o["name"] for o in client.get("/api/organizations").json()
        ]


def test_a_second_app_on_the_same_file_sees_the_data(db_path, today):
    with (
        make_client(today, load_sample_data=True) as first,
        make_client(today, load_sample_data=True) as second,
    ):
        assert _counts(second) == {"organizations": 20, "contacts": 55, "deals": 60}
        created = make_org(first, name="Written by the first app")
        assert (
            second.get(f"/api/organizations/{created['id']}").json()["name"]
            == "Written by the first app"
        )


def test_deleting_every_record_does_not_reload_the_sample_data(db_path, today):
    with make_client(today, load_sample_data=True) as client:
        engine = engine_of(client)
        with engine.begin() as conn:
            for table in (activities, stage_changes, deals, contacts, organizations):
                conn.execute(delete(table))
    with make_client(today, load_sample_data=True) as client:
        assert _counts(client) == {"organizations": 0, "contacts": 0, "deals": 0}
        with engine_of(client).connect() as conn:
            assert conn.execute(select(func.count()).select_from(activities)).scalar_one() == 0


def test_deleting_through_the_api_does_not_reload_either(db_path, today):
    with make_client(today, load_sample_data=True) as client:
        for org in client.get("/api/organizations").json():
            assert client.delete(f"/api/organizations/{org['id']}").status_code == 204
    with make_client(today, load_sample_data=True) as client:
        assert _counts(client)["organizations"] == 0


@pytest.mark.parametrize("folder", ["q?x", "pct%41", "with space"])
def test_the_database_file_is_where_the_path_says(tmp_path, monkeypatch, today, folder):
    # Characters such as ? and % are part of the file name, not URL syntax (4.10).
    path = tmp_path / folder / "accountable.db"
    monkeypatch.setenv("ACCOUNTABLE_DB_PATH", str(path))
    with make_client(today) as client:
        make_org(client)
    assert path.is_file()
    assert sorted(p.name for p in path.parent.iterdir()) == ["accountable.db"]


def test_today_is_the_day_in_the_teams_time_zone(client):
    # The two zones are 25 hours apart, so their dates differ whatever the time is now.
    app = app_of(client)
    app.dependency_overrides.clear()
    days = []
    for name in ("Pacific/Kiritimati", "Pacific/Niue"):
        app.state.settings = make_settings(timezone=ZoneInfo(name))
        days.append(date.fromisoformat(client.get("/api/dashboard").json()["today"]))
    assert days[0] - days[1] in (timedelta(days=1), timedelta(days=2))
