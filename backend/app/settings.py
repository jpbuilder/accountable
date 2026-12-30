"""The settings, read from environment variables at startup (spec 4.14).

An error names the setting and never shows its value, because a value can hold a password.
"""

from __future__ import annotations

import os
import sys
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo, available_timezones

from sqlalchemy import make_url
from sqlalchemy.exc import ArgumentError

SUPABASE_URL = "SUPABASE_URL"
PUBLISHABLE_KEY = "SUPABASE_PUBLISHABLE_KEY"
DATABASE_URL = "DATABASE_URL"
TIMEZONE = "ACCOUNTABLE_TIMEZONE"

LOCAL_HOSTS = ("localhost", "127.0.0.1", "::1")


class SettingsError(Exception):
    """A setting is missing or can't be used. The message names it, without its value."""


@dataclass(frozen=True)
class Settings:
    supabase_url: str
    publishable_key: str
    timezone: ZoneInfo
    # Only the built app has one. Left out of repr because it holds the password.
    database_url: str | None = field(default=None, repr=False)


def read_settings(environ: Mapping[str, str] | None = None, *, built_app: bool = False) -> Settings:
    """Read and check every setting.

    Only the built app needs, or even looks at, DATABASE_URL (decision 13). The caller says which
    app it is, so no setting can point development at the team's records.
    """
    environ = os.environ if environ is None else environ
    needed = [SUPABASE_URL, PUBLISHABLE_KEY]
    if built_app:
        needed += [DATABASE_URL, TIMEZONE]
    missing = [name for name in needed if not _value(environ, name)]
    if missing:
        raise SettingsError(f"Missing settings: {', '.join(missing)}.")
    return Settings(
        supabase_url=_supabase_url(_value(environ, SUPABASE_URL)),
        publishable_key=_publishable_key(_value(environ, PUBLISHABLE_KEY)),
        timezone=read_timezone(environ),
        database_url=_database_url(_value(environ, DATABASE_URL)) if built_app else None,
    )


def read_timezone(environ: Mapping[str, str] | None = None) -> ZoneInfo:
    """The team's time zone (R30), or this computer's when the setting is empty."""
    environ = os.environ if environ is None else environ
    name = _value(environ, TIMEZONE)
    if not name:
        name = _computer_timezone()
        if name not in available_timezones():
            raise SettingsError(f"Can't tell this computer's time zone. Set {TIMEZONE}.")
    # An exact match, so a name that works on a Mac, such as america/new_york, also works on Render.
    if name not in available_timezones():
        raise SettingsError(f"{TIMEZONE} must be a standard name, such as America/New_York.")
    return ZoneInfo(name)


def _value(environ: Mapping[str, str], name: str) -> str:
    return environ.get(name, "").strip()


def _supabase_url(value: str) -> str:
    problem = SettingsError(
        f"{SUPABASE_URL} must be the project's address, such as https://example.supabase.co."
    )
    # A parsing error can quote the value, so it isn't passed on.
    try:
        parts = urlsplit(value)
        _ = parts.port
    except ValueError:
        raise problem from None
    # Plain HTTP only for the stand-in on this computer: the keys that prove a sign-in come from here.
    secure = parts.scheme == "https" or (parts.scheme == "http" and parts.hostname in LOCAL_HOSTS)
    extra = parts.username or parts.password or parts.query or parts.fragment
    if not secure or not parts.hostname or extra or parts.path not in ("", "/"):
        raise problem
    return f"{parts.scheme}://{parts.netloc}"


def _publishable_key(value: str) -> str:
    # The browser is given this key, so a secret key here would be published.
    if not value.startswith("sb_publishable_"):
        raise SettingsError(f"{PUBLISHABLE_KEY} must be a key that starts with sb_publishable_.")
    return value


def _database_url(value: str) -> str:
    problem = SettingsError(
        f"{DATABASE_URL} must be a Postgres address, such as "
        "postgresql://user:password@host:5432/postgres."
    )
    # The first @ ends the password, so another would leave the rest of it in the host, the port or
    # the database's name, which are printed or named in errors. No other character does that.
    if value.count("@") > 1:
        raise SettingsError(
            f"{DATABASE_URL} has more than one @. In the password, write @ as %40 and % as %25."
        )
    # A parsing error can quote part of the password, so it isn't passed on.
    try:
        url = make_url(value)
    except (ArgumentError, ValueError):
        raise problem from None
    # With no user name, what was meant as the password can be read as the port or the database.
    if url.drivername not in ("postgres", "postgresql") or not (
        url.username and url.host and url.database
    ):
        raise problem
    return value


def _computer_timezone(localtime: Path = Path("/etc/localtime")) -> str:
    """This computer's time zone by its standard name, or "" when it can't be told.

    Mac and Linux link /etc/localtime to the zone's file, under a folder named zoneinfo. Python has
    no way to get the name on Windows, so there the setting is needed.
    """
    try:
        target = str(localtime.readlink())
    except OSError:
        return ""
    return target.partition("/zoneinfo/")[2]


def main() -> None:
    """`npm run dev` runs this first. uvicorn's reloader would report a missing setting and stay up."""
    try:
        read_settings()
    except SettingsError as error:
        sys.exit(f"Accountable can't start. {error}")


if __name__ == "__main__":
    main()
