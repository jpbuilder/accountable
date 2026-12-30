"""The settings (spec 4.14, criterion 14): which are needed, and errors that never show a value."""

import json
import os
import shutil
import signal
import string
import subprocess
import sys
import time
from contextlib import suppress
from urllib.parse import quote
from zoneinfo import ZoneInfo

import pytest

from app import settings as settings_module
from app.db import REPO_ROOT, make_postgres_engine
from app.settings import SettingsError, read_settings, read_timezone

DEVELOPMENT = {
    "SUPABASE_URL": "https://example.supabase.co",
    "SUPABASE_PUBLISHABLE_KEY": "sb_publishable_example",
    "ACCOUNTABLE_TIMEZONE": "America/Chicago",
}
BUILT_APP = {**DEVELOPMENT, "DATABASE_URL": "postgresql://team@db.example.com:5432/postgres"}


def test_development_reads_its_settings():
    settings = read_settings(DEVELOPMENT)
    assert settings.supabase_url == "https://example.supabase.co"
    assert settings.publishable_key == "sb_publishable_example"
    assert settings.timezone == ZoneInfo("America/Chicago")


@pytest.mark.parametrize("value", [BUILT_APP["DATABASE_URL"], "not an address"])
def test_development_never_uses_database_url(value):
    assert read_settings({**DEVELOPMENT, "DATABASE_URL": value}).database_url is None


def test_the_built_app_reads_database_url():
    settings = read_settings(BUILT_APP, built_app=True)
    assert settings.database_url == BUILT_APP["DATABASE_URL"]
    assert "db.example.com" not in repr(settings)


def test_the_environment_is_read_when_no_values_are_given(monkeypatch):
    for name, value in DEVELOPMENT.items():
        monkeypatch.setenv(name, value)
    assert read_settings() == read_settings(DEVELOPMENT)
    assert read_timezone() == ZoneInfo("America/Chicago")


@pytest.mark.parametrize("empty", [None, "", "  "])
@pytest.mark.parametrize("name", list(BUILT_APP))
def test_the_built_app_names_a_missing_setting(name, empty):
    values = {key: value for key, value in BUILT_APP.items() if key != name}
    if empty is not None:
        values[name] = empty
    with pytest.raises(SettingsError, match=f"^Missing settings: {name}\\.$"):
        read_settings(values, built_app=True)


def test_every_missing_setting_is_named_at_once():
    with pytest.raises(SettingsError, match="SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY"):
        read_settings({})


@pytest.mark.parametrize(
    ("name", "value"),
    [
        ("SUPABASE_URL", "canary.supabase.co"),
        ("SUPABASE_URL", "http://canary.supabase.co"),
        ("SUPABASE_URL", "https://canary.supabase.co/rest/v1"),
        ("SUPABASE_URL", "https://canary@example.supabase.co"),
        ("SUPABASE_URL", "https://example.supabase.co?canary"),
        ("SUPABASE_URL", "https://example.supabase.co:canary"),
        ("SUPABASE_URL", "https://[canary"),
        ("SUPABASE_URL", "https://"),
        ("SUPABASE_PUBLISHABLE_KEY", "sb_secret_canary"),
        ("DATABASE_URL", "canary"),
        ("DATABASE_URL", "sqlite:///canary.db"),
        ("DATABASE_URL", "postgresql://team@/canary"),
        ("DATABASE_URL", "postgresql://team@db.example.com:canary/postgres"),
        ("ACCOUNTABLE_TIMEZONE", "Mars/canary"),
        ("ACCOUNTABLE_TIMEZONE", "../canary"),
        ("ACCOUNTABLE_TIMEZONE", "america/chicago"),
    ],
)
def test_a_wrong_setting_is_named_and_its_value_is_never_shown(name, value):
    with pytest.raises(SettingsError, match=name) as caught:
        read_settings({**BUILT_APP, name: value}, built_app=True)
    assert "canary" not in str(caught.value)
    # The error it came from can quote the value, so it must not be printed with this one.
    assert caught.value.__cause__ is None
    assert caught.value.__context__ is None or caught.value.__suppress_context__


@pytest.mark.parametrize(
    "address",
    [
        # An @ that isn't written as %40 ends the password early, and what follows it becomes the
        # host, the port, the database or an option. The app prints the host, and a connection
        # error can name the others.
        "postgresql://team:ab@canary@db.example.com:5432/postgres",
        "postgresql://team:@canary@db.example.com:5432/postgres",
        "postgresql://team:canary@@db.example.com:5432/postgres",
        "postgresql://team:ab@canary/cd@db.example.com:5432/postgres",
        "postgresql://team:ab@cd/canary@db.example.com:5432/postgres",
        "postgresql://team:ab@cd:99/canary@db.example.com:5432/postgres",
        "postgresql://team:ab@cd/ef?canary@db.example.com:5432/postgres",
        "postgresql://team:ab@canary#cd@db.example.com:5432/postgres",
        "postgresql://team:ab@canary cd@db.example.com:5432/postgres",
        "postgresql://team:ab@canary%cd@db.example.com:5432/postgres",
    ],
)
def test_an_at_sign_in_the_password_is_refused_with_help(address):
    with pytest.raises(SettingsError, match="DATABASE_URL.*%40") as caught:
        read_settings({**BUILT_APP, "DATABASE_URL": address}, built_app=True)
    assert "canary" not in str(caught.value)


@pytest.mark.parametrize(
    "address",
    [
        # The host is "team", and the password is read as the port.
        "postgresql://team:12345/postgres",
        # The host is "te", and the password is in the database's name.
        "postgresql://te/am:canary@db.example.com:5432/postgres",
        "postgresql://db.example.com:5432/postgres",
    ],
)
def test_a_database_address_without_a_clear_user_name_is_refused(address):
    with pytest.raises(SettingsError, match="DATABASE_URL") as caught:
        read_settings({**BUILT_APP, "DATABASE_URL": address}, built_app=True)
    assert "canary" not in str(caught.value) and "12345" not in str(caught.value)


# Every character that a password can hold and an address can treat specially.
@pytest.mark.parametrize("character", string.punctuation + " \té")
def test_a_correctly_written_password_reaches_the_driver_decoded(character):
    password = f"ab{character}cd{character}"
    address = f"postgresql://team.ref:{quote(password, safe='')}@db.example.com:5432/postgres"
    settings = read_settings({**BUILT_APP, "DATABASE_URL": address}, built_app=True)
    assert settings.database_url is not None
    engine = make_postgres_engine(settings.database_url)
    _, given = engine.dialect.create_connect_args(engine.url)
    assert (given["user"], given["password"]) == ("team.ref", password)
    assert (given["host"], given["port"], given["dbname"]) == ("db.example.com", 5432, "postgres")


# Left as they are, these don't move any of the password.
@pytest.mark.parametrize("character", sorted(set(string.punctuation + " ") - set("@%")))
def test_other_characters_in_a_password_stay_in_it(character):
    address = f"postgresql://team:ab{character}cd@db.example.com:5432/postgres"
    settings = read_settings({**BUILT_APP, "DATABASE_URL": address}, built_app=True)
    assert settings.database_url is not None
    url = make_postgres_engine(settings.database_url).url
    assert (url.password, url.host, url.database) == (
        f"ab{character}cd",
        "db.example.com",
        "postgres",
    )


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("https://example.supabase.co/", "https://example.supabase.co"),
        ("http://127.0.0.1:8030", "http://127.0.0.1:8030"),
        ("http://localhost:8030", "http://localhost:8030"),
    ],
)
def test_the_supabase_address_is_tidied_and_can_be_this_computer(value, expected):
    assert read_settings({**DEVELOPMENT, "SUPABASE_URL": value}).supabase_url == expected


def test_the_time_zone_is_this_computers_unless_set(monkeypatch):
    monkeypatch.setattr(settings_module, "_computer_timezone", lambda: "Europe/Paris")
    assert read_timezone({}) == ZoneInfo("Europe/Paris")
    assert read_timezone({"ACCOUNTABLE_TIMEZONE": "Asia/Tokyo"}) == ZoneInfo("Asia/Tokyo")


@pytest.mark.parametrize("name", ["", "Not/AZone"])
def test_an_unknown_computer_time_zone_asks_for_the_setting(monkeypatch, name):
    monkeypatch.setattr(settings_module, "_computer_timezone", lambda: name)
    with pytest.raises(SettingsError, match="Set ACCOUNTABLE_TIMEZONE"):
        read_timezone({})


@pytest.mark.parametrize(
    ("target", "expected"),
    [
        ("/var/db/timezone/zoneinfo/America/New_York", "America/New_York"),
        ("../usr/share/zoneinfo/Etc/UTC", "Etc/UTC"),
        ("/somewhere/else", ""),
    ],
)
def test_the_computers_time_zone_comes_from_the_localtime_link(tmp_path, target, expected):
    link = tmp_path / "localtime"
    link.symlink_to(target)
    assert settings_module._computer_timezone(link) == expected


def test_no_localtime_link_gives_no_time_zone(tmp_path):
    assert settings_module._computer_timezone(tmp_path / "missing") == ""


def test_npm_run_dev_stops_when_a_setting_is_missing(monkeypatch):
    for name, value in DEVELOPMENT.items():
        monkeypatch.setenv(name, value)
    settings_module.main()
    monkeypatch.delenv("SUPABASE_URL")
    with pytest.raises(SystemExit, match="Missing settings: SUPABASE_URL"):
        settings_module.main()


# The npm scripts that read the settings file. They run for real, in a folder with a made-up
# settings file, where a stand-in for uv writes down what it was given.

FAKE_UV = """#!{python}
import json, os, signal, sys, time
def note(**what):
    with open({log!r}, "a") as log:
        log.write(json.dumps(what) + "\\n")
def stop(*_):
    time.sleep(0.1)
    note(stopped=True)
    sys.exit(0)
signal.signal(signal.SIGINT, stop)
wait, code = os.environ.get("FAKE_WAIT"), int(os.environ.get("FAKE_EXIT", "0"))
note(args=sys.argv[1:], url=os.environ.get("SUPABASE_URL"), key=os.environ.get("FROM_THE_SHELL"),
     answer=None if wait else sys.stdin.readline())
while wait:
    time.sleep(0.01)
sys.exit(code)
"""


class NpmScripts:
    def __init__(self, folder, monkeypatch):
        self.folder = folder
        self.log = folder / "log"
        shutil.copy(REPO_ROOT / "package.json", folder)
        (folder / "frontend").mkdir()
        (folder / "frontend" / "package.json").write_text('{"name": "frontend"}')
        (folder / "bin").mkdir()
        uv = folder / "bin" / "uv"
        uv.write_text(FAKE_UV.format(python=sys.executable, log=str(self.log)))
        uv.chmod(0o755)
        monkeypatch.setenv("PATH", f"{uv.parent}{os.pathsep}{os.environ['PATH']}")
        monkeypatch.setenv("npm_config_update_notifier", "false")

    def write_settings(self, text):
        (self.folder / ".env").write_text(text)

    def start(self, *command):
        return subprocess.Popen(
            ["npm", "run", "--silent", *command],
            cwd=self.folder,
            stdin=subprocess.PIPE,
            text=True,
            start_new_session=True,
        )

    def run(self, *command, answer=""):
        process = self.start(*command)
        process.communicate(answer, timeout=20)
        return process.returncode

    def calls(self):
        return [json.loads(line) for line in self.log.read_text().splitlines()]


@pytest.fixture
def npm_scripts(tmp_path, monkeypatch):
    return NpmScripts(tmp_path, monkeypatch)


@pytest.mark.parametrize(("script", "calls"), [("dev:api", 2), ("start", 1), ("seed", 1)])
def test_the_npm_scripts_read_the_settings_file(npm_scripts, monkeypatch, script, calls):
    npm_scripts.write_settings("SUPABASE_URL=https://file.example\nFROM_THE_SHELL=file\n")
    monkeypatch.setenv("FROM_THE_SHELL", "shell")
    assert npm_scripts.run(script) == 0
    assert len(npm_scripts.calls()) == calls
    for call in npm_scripts.calls():
        # A value already in the shell wins over the file.
        assert (call["url"], call["key"]) == ("https://file.example", "shell")


def test_the_npm_scripts_work_without_a_settings_file(npm_scripts):
    assert npm_scripts.run("start") == 0
    assert npm_scripts.calls()[0]["url"] is None


def test_npm_run_seed_passes_on_its_arguments_its_question_and_its_exit_code(
    npm_scripts, monkeypatch
):
    monkeypatch.setenv("FAKE_EXIT", "3")
    assert npm_scripts.run("seed", "--", "--yes", "--profile", "large", answer="yes\n") == 3
    [call] = npm_scripts.calls()
    assert call["args"][-4:] == ["app.crm.seed", "--yes", "--profile", "large"]
    assert call["answer"] == "yes\n"


def test_npm_run_dev_starts_no_server_when_the_settings_check_fails(npm_scripts, monkeypatch):
    monkeypatch.setenv("FAKE_EXIT", "1")
    assert npm_scripts.run("dev:api") == 1
    assert len(npm_scripts.calls()) == 1


def test_ctrl_c_waits_for_the_app_to_stop(npm_scripts, monkeypatch):
    monkeypatch.setenv("FAKE_WAIT", "1")
    process = npm_scripts.start("start")
    try:
        deadline = time.monotonic() + 15
        while not npm_scripts.log.exists() or not npm_scripts.log.read_text().endswith("\n"):
            assert time.monotonic() < deadline, "The app never started."
            time.sleep(0.01)
        # Ctrl+C in a terminal reaches every program in the group.
        os.killpg(process.pid, signal.SIGINT)
        process.wait(timeout=15)
        assert npm_scripts.calls()[-1] == {"stopped": True}
    finally:
        with suppress(ProcessLookupError):
            os.killpg(process.pid, signal.SIGKILL)
        process.communicate()
