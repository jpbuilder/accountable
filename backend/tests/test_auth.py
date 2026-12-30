"""The sign-in check (R26, spec 4.10, criterion 10), on a small app with one closed route."""

import io
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack, contextmanager
from types import SimpleNamespace
from typing import Annotated
from urllib.error import URLError
from zoneinfo import ZoneInfo

import jwt
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec, rsa
from fastapi import Depends, HTTPException
from fastapi.routing import iter_route_contexts
from fastapi.testclient import TestClient
from jwt.algorithms import ECAlgorithm, RSAAlgorithm
from sqlalchemy import select

from app import auth, main
from app.auth import Person, current_person
from app.crm import seed
from app.crm.tables import app_state
from app.db import make_engine
from app.main import create_app
from app.settings import SettingsError
from tests.conftest import FIXED_TODAY, app_of, client_for
from tests.tokens import (
    JANE,
    KEY_ID,
    SAM,
    SIGNING_KEY,
    claims_for,
    key_server,
    make_settings,
    public_keys,
    sign_token,
)


@contextmanager
def closed_app(**settings):
    app = create_app(settings=make_settings(**settings), load_sample_data=False)

    @app.get("/closed")
    def closed(person: Annotated[Person, Depends(current_person)]) -> dict[str, str]:
        return {"id": person.id, "email": person.email}

    with TestClient(app, base_url="http://localhost") as client:
        yield client


@pytest.fixture
def closed_client(db_path):
    with closed_app() as client:
        yield client


def ask(client, token):
    return client.get("/closed", headers={"Authorization": f"Bearer {token}"})


def assert_refused(response):
    assert response.status_code == 401
    assert response.json() == {"detail": "Sign in to continue."}
    assert response.headers["WWW-Authenticate"] == "Bearer"


@pytest.mark.parametrize("person", [JANE, SAM])
def test_a_good_token_gives_its_person(closed_client, person):
    response = ask(closed_client, sign_token(person))
    assert response.status_code == 200
    assert response.json() == {"id": person.id, "email": person.email}


def test_the_person_comes_only_from_the_token(closed_client):
    response = closed_client.get(
        "/closed",
        params={"id": SAM.id, "email": SAM.email},
        headers={"Authorization": f"Bearer {sign_token(JANE)}", "X-User": SAM.id},
    )
    assert response.json()["id"] == JANE.id


@pytest.mark.parametrize(
    "header",
    [None, "", "Bearer", "Bearer ", "Bearer nonsense", "Bearer a.b.c", "Basic amFuZTpwYXNz"],
)
def test_no_usable_token_is_refused(closed_client, header):
    headers = {} if header is None else {"Authorization": header}
    assert_refused(closed_client.get("/closed", headers=headers))


def test_a_token_under_another_scheme_is_refused(closed_client):
    headers = {"Authorization": f"Basic {sign_token(JANE)}"}
    assert_refused(closed_client.get("/closed", headers=headers))


@pytest.mark.parametrize(
    "claims",
    [
        {"exp": int(time.time()) - 3600},
        {"exp": None},
        {"iss": "https://other.supabase.co/auth/v1"},
        {"iss": None},
        {"aud": "anon"},
        {"aud": None},
        {"role": "anon"},
        {"role": "service_role"},
        {"role": None},
        {"is_anonymous": True},
        {"sub": None},
        {"sub": ""},
        {"email": None},
        {"email": ""},
        {"email": 7},
    ],
    ids=str,
)
def test_a_token_with_a_wrong_claim_is_refused(closed_client, claims):
    assert_refused(ask(closed_client, sign_token(JANE, **claims)))


def test_a_clock_a_few_seconds_behind_supabase_still_signs_in(closed_client):
    now = int(time.time())
    assert ask(closed_client, sign_token(JANE, iat=now + 10)).status_code == 200


def test_an_unsigned_token_is_refused(closed_client):
    token = jwt.encode(claims_for(JANE), "", algorithm="none", headers={"kid": KEY_ID})
    assert_refused(ask(closed_client, token))


@pytest.mark.parametrize("key_id", [KEY_ID, "other-key"])
def test_a_token_signed_by_another_key_is_refused(closed_client, key_id):
    other = ec.generate_private_key(ec.SECP256R1())
    token = jwt.encode(claims_for(JANE), other, algorithm="ES256", headers={"kid": key_id})
    assert_refused(ask(closed_client, token))


def test_a_token_that_names_no_key_is_refused(closed_client):
    assert_refused(ask(closed_client, jwt.encode(claims_for(JANE), SIGNING_KEY, "ES256")))


def test_a_token_changed_after_signing_is_refused(closed_client):
    header, _, signature = sign_token(JANE).split(".")
    payload = sign_token(SAM).split(".")[1]
    assert_refused(ask(closed_client, f"{header}.{payload}.{signature}"))


def test_a_token_signed_by_a_shared_secret_is_refused(closed_client):
    # The usual attack: the public key, which anyone can read, used as if it were a shared secret.
    secret = SIGNING_KEY.public_key().public_bytes(
        serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
    )
    token = jwt.encode(claims_for(JANE), secret, algorithm="HS256", headers={"kid": KEY_ID})
    assert_refused(ask(closed_client, token))


def test_a_project_that_signs_with_rs256_works(db_path):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public = RSAAlgorithm.to_jwk(key.public_key(), as_dict=True)
    body = json.dumps({"keys": [{**public, "kid": "rsa", "alg": "RS256", "use": "sig"}]})
    with key_server(body.encode()) as url, closed_app(supabase_url=url) as client:
        claims = claims_for(JANE, iss=f"{url}/auth/v1")
        token = jwt.encode(claims, key, algorithm="RS256", headers={"kid": "rsa"})
        assert ask(client, token).status_code == 200


@pytest.mark.parametrize(
    ("body", "status"),
    [
        (b"", 500),
        (b"<html>Down for maintenance</html>", 200),
        (b"[]", 200),
        (b'{"keys": []}', 200),
    ],
)
def test_a_fault_fetching_the_keys_gives_a_503(db_path, body, status):
    with key_server(body, status) as url, closed_app(supabase_url=url) as client:
        response = ask(client, sign_token(JANE, iss=f"{url}/auth/v1"))
        assert response.status_code == 503
        assert "sign-in" in response.json()["detail"]
        # Still a 401 with no token: there is nothing to check.
        assert_refused(client.get("/closed"))


def test_an_unreachable_key_server_gives_a_503(db_path):
    with key_server(b"") as url:
        pass  # Closed again, so nothing listens at this address.
    with closed_app(supabase_url=url) as client:
        assert ask(client, sign_token(JANE)).status_code == 503


def test_the_keys_are_kept_when_supabase_goes_away(db_path):
    with ExitStack() as server:
        url = server.enter_context(key_server(json.dumps(public_keys()).encode()))
        with closed_app(supabase_url=url) as client:
            token = sign_token(JANE, iss=f"{url}/auth/v1")
            assert ask(client, token).status_code == 200
            server.close()
            assert ask(client, token).status_code == 200


def test_the_app_uses_the_settings_and_engine_it_is_given(db_path, tmp_path):
    settings = make_settings()
    engine = make_engine(tmp_path / "given.db")
    with client_for(create_app(settings, engine, False), JANE) as client:
        assert client.get("/api/organizations").json() == []
    assert (tmp_path / "given.db").is_file()
    assert not db_path.exists()


def test_settings_are_read_at_startup_and_not_before(db_path, monkeypatch):
    app = create_app(load_sample_data=False)
    settings = make_settings()
    monkeypatch.setenv("SUPABASE_URL", settings.supabase_url)
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", settings.publishable_key)
    monkeypatch.setenv("ACCOUNTABLE_TIMEZONE", settings.timezone.key)
    with TestClient(app):
        assert app.state.settings == settings


@pytest.mark.parametrize("name", ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"])
def test_a_missing_setting_stops_startup(db_path, monkeypatch, name):
    settings = make_settings()
    monkeypatch.setenv("SUPABASE_URL", settings.supabase_url)
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", settings.publishable_key)
    monkeypatch.delenv(name)
    with pytest.raises(SettingsError, match=name), TestClient(create_app()):
        pass
    assert not db_path.exists()


def test_the_sample_data_loads_on_the_teams_today(db_path, monkeypatch):
    # Nothing replaces get_today here, as in a real start.
    asked = []

    def today_in(zone):
        asked.append(zone)
        return FIXED_TODAY

    monkeypatch.setattr(main, "today_in", today_in)
    zones = []
    load = seed.load_sample_data_once

    def load_sample_data_once(*args, zone):
        zones.append(zone)
        return load(*args, zone=zone)

    monkeypatch.setattr(seed, "load_sample_data_once", load_sample_data_once)
    settings = make_settings(timezone=ZoneInfo("Asia/Tokyo"))
    app = create_app(settings)
    with client_for(app, JANE), app.state.engine.connect() as conn:
        loaded = conn.execute(select(app_state.c.value)).scalar_one()
    assert loaded == FIXED_TODAY.isoformat()
    # The times of the sample activities are in the team's zone too, not the server's.
    assert asked == zones == [ZoneInfo("Asia/Tokyo")]


# Every route


# The only addresses that work without a sign-in. Anything added here is open to everyone.
OPEN_ROUTES = {"/api/health", "/config.json"}


def every_route(app):
    for route in iter_route_contexts(app.routes):
        for method in sorted(route.methods or {"GET"}):
            yield method, route.path


def test_every_route_but_the_open_ones_needs_a_sign_in(client, signed_out_client):
    routes = [route for route in every_route(app_of(client)) if route[1] not in OPEN_ROUTES]
    # Enough to know that the list is the app's real one.
    assert ("GET", "/api/me") in routes
    assert ("PATCH", "/api/deals/{deal_id}") in routes
    assert len(routes) > 20
    for method, path in routes:
        response = signed_out_client.request(method, re.sub(r"{\w+}", "1", path))
        assert response.status_code == 401, f"{method} {path}"


@pytest.mark.parametrize("content", ["{broken", "{}", '{"name": 7}', ""])
def test_a_bad_request_without_a_sign_in_is_a_401(client, signed_out_client, content):
    headers = {"Content-Type": "application/json"}
    for method, path in every_route(app_of(client)):
        if method in ("POST", "PATCH", "PUT"):
            url = re.sub(r"{\w+}", "not-a-number", path)
            response = signed_out_client.request(method, url, content=content, headers=headers)
            assert response.status_code == 401, f"{method} {path}"
    # Signed in, the same broken request is told what is wrong with it.
    response = client.post("/api/organizations", content="{broken", headers=headers)
    assert response.status_code == 422


def test_a_body_that_cannot_be_read_is_a_401_signed_out(client, signed_out_client):
    not_utf8 = {"content": b'{"name": "\xff"}', "headers": {"Content-Type": "application/json"}}
    for method, path in every_route(app_of(client)):
        if method in ("POST", "PATCH", "PUT"):
            url = re.sub(r"{\w+}", "1", path)
            assert_refused(signed_out_client.request(method, url, **not_utf8))
    # Signed in, FastAPI's own answer is unchanged.
    response = client.post("/api/organizations", **not_utf8)
    assert response.status_code == 400
    assert response.json() == {"detail": "There was an error parsing the body"}


@pytest.mark.parametrize("status", [400, 404, 409, 413])
def test_a_closed_route_leaves_every_other_error_alone(client, signed_out_client, status):
    router = auth.closed_router("/api/raises")

    @router.post("")
    def raises() -> None:
        raise HTTPException(status, "Its own message.", headers={"X-Kept": "yes"})

    app_of(client).include_router(router)
    response = client.post("/api/raises")
    assert response.status_code == status
    assert response.json() == {"detail": "Its own message."}
    assert response.headers["X-Kept"] == "yes"
    assert_refused(signed_out_client.post("/api/raises"))


def test_the_open_routes_need_no_sign_in(signed_out_client):
    assert signed_out_client.get("/api/health").text == "ok"
    response = signed_out_client.get("/config.json")
    assert response.json() == {
        "supabase_url": make_settings().supabase_url,
        "publishable_key": "sb_publishable_test",
    }


@pytest.mark.parametrize("path", ["/docs", "/redoc", "/openapi.json"])
def test_the_api_documentation_pages_are_off(client, path):
    assert client.get(path).status_code == 404


def test_me_gives_the_person_and_the_teams_time_zone(client, sam_client):
    assert client.get("/api/me").json() == {
        "name": "Jane Smith",
        "initials": "JS",
        "email": "jane.smith@example.com",
        "timezone": "America/New_York",
    }
    assert sam_client.get("/api/me").json()["name"] == "Sam Lee"


# How often the keys are fetched


class FakeSupabase:
    """Counts the fetches, chooses the answer to each, and moves time on without waiting."""

    def __init__(self, monkeypatch):
        self.fetches = 0
        self.keys = public_keys()
        self.down = False
        self.now = 1000.0
        self.answer_seconds = 0.0
        clock = SimpleNamespace(monotonic=lambda: self.now)
        for module in ("app.auth", "jwt.jwks_client", "jwt.jwk_set_cache", "jwt.api_jwk"):
            monkeypatch.setattr(f"{module}.time", clock)
        # The network request alone, so the real rules about when to make one still run.
        monkeypatch.setattr("urllib.request.OpenerDirector.open", self._answer)

    def _answer(self, _request, timeout):
        self.fetches += 1
        time.sleep(self.answer_seconds)
        if self.down:
            raise URLError("down")
        return io.BytesIO(json.dumps(self.keys).encode())


@pytest.fixture
def supabase(monkeypatch):
    return FakeSupabase(monkeypatch)


def token_naming(key_id, key=SIGNING_KEY):
    return jwt.encode(claims_for(JANE), key, algorithm="ES256", headers={"kid": key_id})


def test_unknown_keys_cause_no_extra_fetches(supabase, closed_client):
    for number in range(20):
        assert_refused(ask(closed_client, token_naming(f"unknown-{number}")))
    assert supabase.fetches == 1
    supabase.now += auth.KEYS_WAIT_SECONDS
    for number in range(20):
        assert_refused(ask(closed_client, token_naming(f"unknown-{number}")))
    assert supabase.fetches == 2
    # Signed-in people are not affected.
    assert ask(closed_client, sign_token(JANE)).status_code == 200


def test_a_new_key_works_after_the_wait(supabase, closed_client):
    assert ask(closed_client, sign_token(JANE)).status_code == 200
    new_key = ec.generate_private_key(ec.SECP256R1())
    public = ECAlgorithm.to_jwk(new_key.public_key(), as_dict=True)
    supabase.keys["keys"].append({**public, "kid": "new", "alg": "ES256", "use": "sig"})
    supabase.now += auth.KEYS_WAIT_SECONDS
    assert ask(closed_client, token_naming("new", new_key)).status_code == 200
    assert supabase.fetches == 2


def test_a_key_that_was_taken_away_stops_working(supabase, closed_client):
    assert ask(closed_client, sign_token(JANE)).status_code == 200
    supabase.keys["keys"][0]["kid"] = "another"
    supabase.now += auth.KEYS_KEPT_SECONDS + 1
    assert_refused(ask(closed_client, sign_token(JANE)))


def test_fetches_are_limited_while_supabase_is_down(supabase, closed_client):
    supabase.down = True
    for _ in range(20):
        assert ask(closed_client, sign_token(JANE)).status_code == 503
    assert supabase.fetches == 1
    supabase.down = False
    supabase.now += auth.KEYS_WAIT_AFTER_FAULT_SECONDS
    assert ask(closed_client, sign_token(JANE)).status_code == 200
    assert supabase.fetches == 2


def test_kept_keys_still_sign_people_in_while_supabase_is_down(supabase, closed_client):
    assert ask(closed_client, sign_token(JANE)).status_code == 200
    supabase.down = True
    supabase.now += auth.KEYS_WAIT_SECONDS
    assert ask(closed_client, token_naming("unknown")).status_code == 503
    assert ask(closed_client, sign_token(JANE)).status_code == 200


def test_requests_that_arrive_together_share_one_fetch(supabase):
    supabase.answer_seconds = 0.05
    keys = auth.KeyClient(make_settings())
    with ThreadPoolExecutor(8) as pool:
        answers = list(pool.map(lambda _: keys.get_signing_keys(), range(8)))
    assert [len(answer) for answer in answers] == [1] * 8
    assert supabase.fetches == 1
