"""Sign-in tokens for the tests: a key made once per run, and tokens for invented people.

The app checks these tokens with the same code as real ones. Its settings point at a small server on
this computer that gives out the public key, as Supabase does.
"""

from __future__ import annotations

import json
import threading
import time
from collections.abc import Generator
from contextlib import contextmanager
from functools import cache
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any
from zoneinfo import ZoneInfo

import jwt
from cryptography.hazmat.primitives.asymmetric import ec
from jwt.algorithms import ECAlgorithm

from app.auth import Person
from app.settings import Settings

JANE = Person(id="00000000-0000-4000-8000-000000000001", email="jane.smith@example.com")
SAM = Person(id="00000000-0000-4000-8000-000000000002", email="sam.lee@example.com")

KEY_ID = "test-key"
SIGNING_KEY = ec.generate_private_key(ec.SECP256R1())


def public_keys() -> dict[str, Any]:
    """The answer Supabase gives at its public keys address."""
    key = ECAlgorithm.to_jwk(SIGNING_KEY.public_key(), as_dict=True)
    return {"keys": [{**key, "kid": KEY_ID, "alg": "ES256", "use": "sig"}]}


def _start_server(body: bytes, status: int) -> ThreadingHTTPServer:
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            found = self.path == "/auth/v1/.well-known/jwks.json"
            self.send_response(status if found else 404)
            self.end_headers()
            self.wfile.write(body if found else b"")

        def log_message(self, format: str, *args: Any) -> None:
            """Keep the test output quiet."""

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, args=(0.01,), daemon=True).start()
    return server


def _address(server: ThreadingHTTPServer) -> str:
    return f"http://127.0.0.1:{server.server_port}"


@contextmanager
def key_server(body: bytes, status: int = 200) -> Generator[str]:
    """A server whose public keys address gives this answer. Yields its address."""
    server = _start_server(body, status)
    try:
        yield _address(server)
    finally:
        server.shutdown()
        server.server_close()


@cache
def supabase_url() -> str:
    """The address of the server that gives out this run's key. Starts it on first use."""
    return _address(_start_server(json.dumps(public_keys()).encode(), 200))


def make_settings(**changes: Any) -> Settings:
    """Settings for an app under test, which accepts the tokens from sign_token."""
    values: dict[str, Any] = {
        "supabase_url": supabase_url(),
        "publishable_key": "sb_publishable_test",
        "timezone": ZoneInfo("America/New_York"),
    }
    return Settings(**{**values, **changes})


def claims_for(person: Person, **claims: Any) -> dict[str, Any]:
    """What Supabase puts in a token. A claim given as None is left out."""
    now = int(time.time())
    values = {
        # Only when it is needed, as this starts the server.
        "iss": claims["iss"] if "iss" in claims else f"{supabase_url()}/auth/v1",
        "aud": "authenticated",
        "role": "authenticated",
        "sub": person.id,
        "email": person.email,
        "is_anonymous": False,
        "iat": now,
        "exp": now + 3600,
        **claims,
    }
    return {name: value for name, value in values.items() if value is not None}


def sign_token(person: Person, **claims: Any) -> str:
    """A token that signs this person in, unless a changed claim makes it a bad one."""
    return jwt.encode(
        claims_for(person, **claims), SIGNING_KEY, algorithm="ES256", headers={"kid": KEY_ID}
    )
