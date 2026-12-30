"""Who is signed in: checks the Supabase token that comes with each request (spec 4.10)."""

from __future__ import annotations

import logging
import threading
import time
from collections.abc import Callable, Coroutine
from dataclasses import dataclass
from typing import Annotated, Any

import jwt
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.crm.rules import initials, person_name
from app.settings import Settings

logger = logging.getLogger(__name__)

# Public key signatures only. Supabase's older shared secret (HS256) is never accepted.
ALGORITHMS = ("ES256", "RS256")
# Supabase uses this word for both the audience and the role of someone who signed in.
SIGNED_IN = "authenticated"
KEYS_KEPT_SECONDS = 300
KEYS_TIMEOUT_SECONDS = 5
# Anyone can send a token that names an unknown key, so the wait between fetches is limited. It is
# also how long a new key can take to work after Supabase changes its keys.
KEYS_WAIT_SECONDS = 30
# Shorter, so sign-in works again soon after a fault. It still limits how many requests wait for
# Supabase while it doesn't answer.
KEYS_WAIT_AFTER_FAULT_SECONDS = 5
# This computer's clock and Supabase's can differ a little, and a new token must work at once.
CLOCK_LEEWAY_SECONDS = 30


@dataclass(frozen=True)
class Person:
    """The signed-in person, taken only from a checked token."""

    id: str
    email: str


def _issuer(settings: Settings) -> str:
    return f"{settings.supabase_url}/auth/v1"


class KeyClient(jwt.PyJWKClient):
    """Fetches the project's public keys when first needed, and keeps them for a few minutes.

    PyJWKClient waits between fetches only after one that worked. This one also waits after a fault,
    so signed-out requests can't each cause a fetch while Supabase is down.
    """

    def __init__(self, settings: Settings) -> None:
        super().__init__(
            f"{_issuer(settings)}/.well-known/jwks.json",
            lifespan=KEYS_KEPT_SECONDS,
            timeout=KEYS_TIMEOUT_SECONDS,
            cooldown_duration=KEYS_WAIT_SECONDS,
        )
        self._fetch_lock = threading.Lock()
        self._last_fault: float | None = None

    def get_jwk_set(self, refresh: bool = False) -> jwt.PyJWKSet:
        cache = self.jwk_set_cache
        if not refresh and cache is not None and cache.get() is not None:
            return super().get_jwk_set()
        # One fetch at a time. Requests that arrive together, as when a page opens, share its
        # answer: PyJWKClient looks for kept keys again once it is their turn.
        with self._fetch_lock:
            return super().get_jwk_set(refresh)

    def fetch_data(self) -> Any:
        if (
            self._last_fault is not None
            and time.monotonic() - self._last_fault < KEYS_WAIT_AFTER_FAULT_SECONDS
        ):
            raise jwt.PyJWKClientConnectionError("The last fetch failed a moment ago.")
        try:
            keys = super().fetch_data()
        except Exception:
            self._last_fault = time.monotonic()
            raise
        self._last_fault = None
        return keys


def _not_signed_in() -> HTTPException:
    return HTTPException(401, "Sign in to continue.", headers={"WWW-Authenticate": "Bearer"})


def _signing_key(keys: KeyClient, token: str) -> jwt.PyJWK:
    """The public key the token names: 401 if there is no such key, 503 if the keys can't be had."""
    # Checked first, so a token that could never pass doesn't cause a fetch.
    try:
        header = jwt.get_unverified_header(token)
    except jwt.PyJWTError:
        raise _not_signed_in() from None
    if header.get("alg") not in ALGORITHMS or not header.get("kid"):
        raise _not_signed_in()
    try:
        # A key we have is used at once, so nobody waits while another request looks for a new one.
        key = keys.match_kid(keys.get_signing_keys(), header["kid"])
        if key is not None:
            return key
        try:
            # Looks again for a new key. An error that isn't about the connection now means that no
            # key has this id: PyJWKClient uses one error type for that and for a bad answer.
            return keys.get_signing_key(header["kid"])
        except jwt.PyJWKClientConnectionError:
            raise
        except jwt.PyJWKClientError:
            raise _not_signed_in() from None
    except (jwt.PyJWTError, OSError, ValueError) as error:
        logger.warning("Can't fetch the keys that check a sign-in: %s", error)
        raise HTTPException(503, "Can't check your sign-in right now. Try again soon.") from error


def _check_token(token: str, settings: Settings, keys: KeyClient) -> Person:
    key = _signing_key(keys, token)
    try:
        claims: dict[str, Any] = jwt.decode(
            token,
            key,
            algorithms=list(ALGORITHMS),
            audience=SIGNED_IN,
            issuer=_issuer(settings),
            leeway=CLOCK_LEEWAY_SECONDS,
            options={"require": ["exp", "iss", "aud", "sub"]},
        )
    except jwt.PyJWTError:
        raise _not_signed_in() from None
    person_id, email = claims["sub"], claims.get("email")
    if claims.get("role") != SIGNED_IN or claims.get("is_anonymous"):
        raise _not_signed_in()
    if not person_id or not isinstance(email, str) or not email:
        raise _not_signed_in()
    return Person(id=person_id, email=email)


_bearer = HTTPBearer(auto_error=False)


def current_person(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> Person:
    """The dependency that closes a route: the signed-in person, or a 401 or 503."""
    if credentials is None:
        raise _not_signed_in()
    state = request.app.state
    return _check_token(credentials.credentials, state.settings, state.sign_in_keys)


# FastAPI's answer to a body it can't read, such as one that isn't UTF-8. It raises this one as
# Starlette's HTTPException, which its own is a kind of.
UNREADABLE_BODY = (400, "There was an error parsing the body")


class _ClosedRoute(APIRoute):
    """A route that checks the sign-in before it complains about the request.

    FastAPI reads a JSON body before it runs any dependency. Without this, someone signed out would
    get a 422 for broken JSON, or a 400 for a body that can't be read at all, not a 401.
    """

    def get_route_handler(self) -> Callable[[Request], Coroutine[Any, Any, Response]]:
        handler = super().get_route_handler()

        async def check_sign_in(request: Request) -> None:
            await run_in_threadpool(current_person, request, await _bearer(request))

        async def checked(request: Request) -> Response:
            try:
                return await handler(request)
            except RequestValidationError:
                await check_sign_in(request)
                raise
            except StarletteHTTPException as error:
                # Any other one comes from a dependency or the route, after the sign-in check.
                if (error.status_code, error.detail) == UNREADABLE_BODY:
                    await check_sign_in(request)
                raise

        return checked


def closed_router(prefix: str) -> APIRouter:
    """A router whose every route needs a sign-in (R26)."""
    return APIRouter(
        prefix=prefix, dependencies=[Depends(current_person)], route_class=_ClosedRoute
    )


router = closed_router("/api")


class Me(BaseModel):
    name: str
    initials: str
    email: str
    # The team's time zone, by its standard name (R30).
    timezone: str


@router.get("/me", response_model=Me)
def get_me(request: Request, person: Annotated[Person, Depends(current_person)]) -> Me:
    name = person_name(person.email)
    settings: Settings = request.app.state.settings
    return Me(
        name=name, initials=initials(name), email=person.email, timezone=settings.timezone.key
    )
