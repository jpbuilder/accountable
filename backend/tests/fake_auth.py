"""A stand-in for Supabase Auth, for the end-to-end tests and ui-check (spec 4.13).

It signs in two invented people with the calls that @supabase/auth-js makes. It runs only on this
computer, makes a new signing key each time it starts, and keeps nothing. The app checks its tokens
with the same code as real ones.

Start it with `uv run --directory backend python -m tests.fake_auth`. ACCOUNTABLE_FAKE_AUTH_PORT
sets the port, or it is 8030. Then start the app with SUPABASE_URL=http://127.0.0.1:8030.
"""

from __future__ import annotations

import os
import secrets
import time
from typing import Annotated, Any, Literal

import jwt
import uvicorn
from fastapi import Depends, FastAPI, Header, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from app.auth import Person
from tests.tokens import JANE, SAM, SIGNING_KEY, public_keys, sign_token

# Invented, and works only here.
PASSWORD = "only-for-the-tests"
PEOPLE = {person.email: person for person in (JANE, SAM)}
TOKEN_SECONDS = 3600


class AuthError(Exception):
    def __init__(self, status: int, code: str, message: str) -> None:
        self.status, self.code, self.message = status, code, message


class TokenRequest(BaseModel):
    email: str = ""
    password: str = ""
    refresh_token: str = ""


def _user(person: Person) -> dict[str, Any]:
    return {
        "id": person.id,
        "aud": "authenticated",
        "role": "authenticated",
        "email": person.email,
        "app_metadata": {},
        "user_metadata": {},
        "created_at": "2026-01-01T00:00:00Z",
    }


def _need_key(apikey: Annotated[str, Header()] = "") -> None:
    if not apikey.startswith("sb_publishable_"):
        raise AuthError(401, "no_api_key", "No API key found in request")


def session_of(request: Request) -> tuple[str, Person]:
    """The session that a token belongs to, and its person."""
    sessions = request.app.state.sessions
    token = request.headers.get("Authorization", "").removeprefix("Bearer ")
    try:
        claims = jwt.decode(
            token, SIGNING_KEY.public_key(), algorithms=["ES256"], audience="authenticated"
        )
    except jwt.PyJWTError:
        raise AuthError(401, "bad_jwt", "Invalid token") from None
    if claims["session_id"] not in sessions:
        raise AuthError(403, "session_not_found", "Session does not exist")
    return claims["session_id"], sessions[claims["session_id"]][1]


def make_fake_auth() -> FastAPI:
    app = FastAPI(openapi_url=None)
    # The browser calls this from the app's address, which is another port on this computer.
    app.add_middleware(
        CORSMiddleware,
        allow_origin_regex=r"http://(localhost|127\.0\.0\.1):\d+",
        allow_methods=["*"],
        allow_headers=["*"],
    )
    # Each session's current refresh token, and who it belongs to.
    sessions: dict[str, tuple[str, Person]] = {}
    app.state.sessions = sessions

    @app.exception_handler(AuthError)
    async def auth_error(_request: Request, error: AuthError):
        body = {"code": error.status, "error_code": error.code, "msg": error.message}
        return JSONResponse(body, status_code=error.status)

    @app.get("/auth/v1/.well-known/jwks.json")
    def keys() -> dict[str, Any]:
        return public_keys()

    @app.post("/auth/v1/token", dependencies=[Depends(_need_key)])
    def token(
        body: TokenRequest, request: Request, grant_type: Literal["password", "refresh_token"]
    ) -> dict[str, Any]:
        if grant_type == "password":
            person = PEOPLE.get(body.email.strip().lower())
            if person is None or body.password != PASSWORD:
                raise AuthError(400, "invalid_credentials", "Invalid login credentials")
            session_id = secrets.token_hex(16)
        else:
            found = [key for key, (current, _) in sessions.items() if current == body.refresh_token]
            if not found:
                raise AuthError(400, "refresh_token_not_found", "Invalid Refresh Token")
            session_id = found[0]
            person = sessions[session_id][1]
        refresh_token = secrets.token_hex(16)
        sessions[session_id] = (refresh_token, person)
        now = int(time.time())
        return {
            # The issuer is the address the browser used, which is the app's SUPABASE_URL.
            "access_token": sign_token(
                person,
                iss=f"{request.base_url}auth/v1",
                iat=now,
                exp=now + TOKEN_SECONDS,
                session_id=session_id,
            ),
            "token_type": "bearer",
            "expires_in": TOKEN_SECONDS,
            "expires_at": now + TOKEN_SECONDS,
            "refresh_token": refresh_token,
            "user": _user(person),
        }

    @app.get("/auth/v1/user", dependencies=[Depends(_need_key)])
    def user(session: Annotated[tuple[str, Person], Depends(session_of)]) -> dict[str, Any]:
        return _user(session[1])

    @app.post("/auth/v1/logout", dependencies=[Depends(_need_key)])
    def logout(
        session: Annotated[tuple[str, Person], Depends(session_of)],
        scope: Literal["global", "local", "others"] = "global",
    ) -> Response:
        session_id, person = session
        for key, (_, owner) in list(sessions.items()):
            mine = key == session_id
            if owner == person and (scope == "global" or mine == (scope == "local")):
                del sessions[key]
        return Response(status_code=204)

    return app


if __name__ == "__main__":
    # Only this computer can reach it, whatever the settings say.
    port = int(os.environ.get("ACCOUNTABLE_FAKE_AUTH_PORT") or "8030")
    uvicorn.run(make_fake_auth(), host="127.0.0.1", port=port, log_level="warning")
