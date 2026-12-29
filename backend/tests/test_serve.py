"""The built app (R32, spec 4.10, criterion 13), on a temporary SQLite file, and the stand-in for
Supabase Auth that the end-to-end tests sign in with (4.13)."""

import os

import pytest
from fastapi.testclient import TestClient

from app import serve
from app.db import make_engine
from tests.conftest import client_for
from tests.fake_auth import PASSWORD, make_fake_auth
from tests.helpers import make_org
from tests.tokens import JANE, SAM, make_settings, supabase_url

RENDER_HOST = "accountable-example.onrender.com"
BROWSER = {"Accept": "text/html,application/xhtml+xml,*/*;q=0.8"}
INDEX = "<!doctype html><title>Accountable</title>"


@pytest.fixture
def files(tmp_path):
    """A small built frontend, with a file beside it that nobody may read."""
    folder = tmp_path / "dist"
    (folder / "assets").mkdir(parents=True)
    (folder / "index.html").write_text(INDEX)
    (folder / "assets" / "index-abc123.js").write_text("console.log('app')")
    (tmp_path / "private.txt").write_text("private")
    return folder


def build(files, database, render_host=""):
    return serve.build_app(
        make_settings(), make_engine(database), files=files, render_host=render_host
    )


@pytest.fixture
def built(files, migrated_copy):
    with client_for(build(files, migrated_copy), None) as client:
        yield client


@pytest.mark.parametrize("path", ["/", "/dashboard", "/contacts/12", "/pipeline", "/no/such/page"])
def test_a_page_address_gets_the_app(built, path):
    response = built.get(path, headers=BROWSER)
    assert response.status_code == 200
    assert response.text == INDEX
    # Checked again on every visit, so a new version shows at once.
    assert response.headers["Cache-Control"] == "no-cache"


def test_the_apps_own_files_are_kept_by_the_browser(built):
    response = built.get("/assets/index-abc123.js")
    assert response.text == "console.log('app')"
    assert "javascript" in response.headers["Content-Type"]
    assert response.headers["Cache-Control"] == "public, max-age=31536000, immutable"


def test_a_missing_file_is_not_answered_with_the_page(built):
    # A script that got the page would fail with a confusing error, and could be kept for a year.
    assert built.get("/assets/index-old.js").status_code == 404
    response = built.get("/assets/index-old.js", headers=BROWSER)
    assert response.headers["Cache-Control"] == "no-cache"


@pytest.mark.parametrize("method", ["GET", "POST", "PATCH", "DELETE"])
@pytest.mark.parametrize("path", ["/api", "/api/", "/api/nothing", "/api/nothing/here"])
def test_an_unknown_api_address_is_a_404_in_json(built, method, path):
    response = built.request(method, path, headers=BROWSER)
    assert response.status_code == 404
    assert response.json() == {"detail": "Not Found"}


@pytest.mark.parametrize(
    "path",
    [
        "/../private.txt",
        "/%2e%2e/private.txt",
        "/..%2fprivate.txt",
        "/assets/../../private.txt",
        "/assets/%2e%2e/%2e%2e/private.txt",
        "/..%5cprivate.txt",
        "//private.txt",
        "/private.txt%00.js",
    ],
)
def test_a_path_cannot_reach_files_outside_the_frontend(built, path):
    for headers in ({}, BROWSER):
        response = built.get(path, headers=headers)
        assert response.status_code in (200, 404)
        assert "private" not in response.text


def test_a_link_cannot_lead_outside_the_frontend(built, files):
    (files / "link.txt").symlink_to(files.parent / "private.txt")
    assert built.get("/link.txt").status_code == 404


def test_the_api_works_and_still_needs_a_sign_in(built):
    assert built.get("/api/health").text == "ok"
    assert built.get("/config.json").json()["supabase_url"] == supabase_url()
    assert built.get("/api/organizations", headers=BROWSER).status_code == 401
    jane = client_for(built.app, JANE)
    created = make_org(jane, name="From the built app")
    assert jane.get(f"/api/organizations/{created['id']}").json()["name"] == "From the built app"


def test_the_built_app_loads_the_sample_data_once(files, db_path):
    for _ in range(2):
        with client_for(build(files, db_path), JANE) as jane:
            assert len(jane.get("/api/organizations").json()) == 20


@pytest.mark.parametrize(
    ("render_host", "host", "status"),
    [
        (RENDER_HOST, RENDER_HOST, 200),
        (RENDER_HOST, "localhost", 200),
        (RENDER_HOST, "other.onrender.com", 400),
        (RENDER_HOST, "example.com", 400),
        ("", "localhost", 200),
        ("", RENDER_HOST, 400),
    ],
)
def test_only_the_apps_own_host_names_are_accepted(files, migrated_copy, render_host, host, status):
    with TestClient(build(files, migrated_copy, render_host)) as client:
        for path in ("/", "/api/health", "/config.json"):
            response = client.get(path, headers={**BROWSER, "Host": host})
            assert response.status_code == status


# Starting it


@pytest.fixture
def start(monkeypatch, files):
    """Runs main() up to the point where the server would start, and gives what it was told."""
    monkeypatch.setattr(serve, "FRONTEND_FILES", files)
    monkeypatch.setattr(serve, "build_app", lambda _settings, engine, render_host: engine)
    started = {}
    monkeypatch.setattr(serve.uvicorn, "run", lambda app, **told: started.update(told, app=app))
    settings = make_settings()
    monkeypatch.setenv("SUPABASE_URL", settings.supabase_url)
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", settings.publishable_key)
    address = "postgresql://canary-user:canary-word@db.example.com:5432/canary-name"
    monkeypatch.setenv("DATABASE_URL", address)
    for name in ("PORT", "RENDER_EXTERNAL_HOSTNAME"):
        monkeypatch.delenv(name, raising=False)

    def run():
        serve.main()
        return started

    return run


def test_it_starts_on_this_computer_only_and_prints_only_the_database_host(start, capfd):
    started = start()
    assert (started["host"], started["port"]) == ("127.0.0.1", 8000)
    assert started["app"].dialect.name == "postgresql"
    printed = capfd.readouterr()
    assert printed.out == "Using the team's database at db.example.com\n"
    assert printed.err == ""


def test_on_render_it_takes_visitors_on_renders_port(start, monkeypatch):
    monkeypatch.setenv("RENDER_EXTERNAL_HOSTNAME", RENDER_HOST)
    monkeypatch.setenv("PORT", "10000")
    started = start()
    assert (started["host"], started["port"]) == ("0.0.0.0", 10000)


@pytest.mark.parametrize(
    ("name", "value"),
    [("DATABASE_URL", ""), ("ACCOUNTABLE_TIMEZONE", ""), ("PORT", "canary"), ("PORT", "70000")],
)
def test_a_missing_or_wrong_setting_stops_it(start, monkeypatch, name, value):
    monkeypatch.setenv(name, value)
    with pytest.raises(SystemExit, match=name) as caught:
        start()
    assert "canary" not in str(caught.value)


def test_it_asks_for_the_frontend_to_be_built(start, files):
    os.remove(files / "index.html")
    with pytest.raises(SystemExit, match="npm run build"):
        start()


# The stand-in for Supabase Auth


@pytest.fixture
def fake_auth():
    # The same address as the app's settings, which hold the same public key.
    headers = {"apikey": "sb_publishable_test"}
    with TestClient(make_fake_auth(), base_url=supabase_url(), headers=headers) as client:
        yield client


def sign_in(fake_auth, person, password=PASSWORD):
    body = {"email": person.email, "password": password}
    return fake_auth.post("/auth/v1/token?grant_type=password", json=body)


def bearer(session):
    return {"Authorization": f"Bearer {session['access_token']}"}


def renew(fake_auth, session):
    body = {"refresh_token": session["refresh_token"]}
    return fake_auth.post("/auth/v1/token?grant_type=refresh_token", json=body)


@pytest.mark.parametrize("person", [JANE, SAM])
def test_the_stand_ins_tokens_pass_the_apps_own_check(fake_auth, signed_out_client, person):
    session = sign_in(fake_auth, person).json()
    for current in (session, renew(fake_auth, session).json()):
        assert current["user"]["email"] == person.email
        response = signed_out_client.get("/api/me", headers=bearer(current))
        assert response.json()["email"] == person.email


def test_the_stand_in_refuses_a_wrong_password_and_an_unknown_person(fake_auth):
    stranger = {"email": "nobody@example.com", "password": PASSWORD}
    wrong = sign_in(fake_auth, JANE, "wrong")
    unknown = fake_auth.post("/auth/v1/token?grant_type=password", json=stranger)
    for response in (wrong, unknown):
        assert response.status_code == 400
        assert response.json()["error_code"] == "invalid_credentials"


def test_signing_out_of_the_stand_in_ends_only_that_session(fake_auth):
    here, there = sign_in(fake_auth, JANE).json(), sign_in(fake_auth, JANE).json()
    assert fake_auth.get("/auth/v1/user", headers=bearer(here)).json()["id"] == JANE.id
    response = fake_auth.post("/auth/v1/logout?scope=local", headers=bearer(here))
    assert response.status_code == 204
    assert renew(fake_auth, here).json()["error_code"] == "refresh_token_not_found"
    assert fake_auth.get("/auth/v1/user", headers=bearer(here)).status_code == 403
    assert renew(fake_auth, there).status_code == 200


def test_the_stand_in_needs_the_publishable_key_and_a_real_token(fake_auth):
    assert fake_auth.get("/auth/v1/user", headers={"Authorization": "Bearer x"}).status_code == 401
    assert fake_auth.post("/auth/v1/logout", headers={"apikey": ""}).status_code == 401


def test_the_stand_in_answers_only_pages_on_this_computer(fake_auth):
    for origin, allowed in [("http://localhost:5180", True), ("https://example.com", False)]:
        response = fake_auth.get("/auth/v1/.well-known/jwks.json", headers={"Origin": origin})
        assert ("access-control-allow-origin" in response.headers) == allowed


@pytest.mark.parametrize("path", ["token?grant_type=password", "logout?scope=local", "user"])
def test_the_stand_in_lets_the_browser_send_what_auth_js_sends(fake_auth, path):
    # The browser asks first, because the app and the stand-in are on different ports.
    sent = ["apikey", "authorization", "content-type", "x-client-info", "x-supabase-api-version"]
    headers = {
        "Origin": "http://localhost:5180",
        "Access-Control-Request-Method": "GET" if path == "user" else "POST",
        "Access-Control-Request-Headers": ",".join(sent),
    }
    response = fake_auth.options(f"/auth/v1/{path}", headers=headers)
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:5180"
    allowed = response.headers["access-control-allow-headers"].lower().replace(" ", "").split(",")
    assert set(sent) <= set(allowed)


def test_the_browser_can_read_why_a_sign_in_failed(fake_auth):
    headers = {"Origin": "http://localhost:5180"}
    body = {"email": JANE.email, "password": "wrong"}
    response = fake_auth.post("/auth/v1/token?grant_type=password", json=body, headers=headers)
    assert response.status_code == 400
    assert response.headers["access-control-allow-origin"] == "http://localhost:5180"
