"""No raw SQL in the backend (TECH_STACK.md, spec 4.3 and decision 14).

The check is a text search, so it uses precise patterns: a call to `text(` as a whole word, and an
`execute` or `exec_driver_sql` call whose first argument is a string literal.
"""

import re
from pathlib import Path

APP_DIR = Path(__file__).resolve().parents[1] / "app"

TEXT_CALL = re.compile(r"(?<![\w.])text\s*\(|\bsqlalchemy\.text\s*\(|\bsql\.text\s*\(")
STRING_EXECUTE = re.compile(
    r"\.(?:execute|executescript|executemany|exec_driver_sql)\s*\(\s*[rbfu]*['\"]"
)
TEXT_IMPORT = re.compile(r"from\s+sqlalchemy(?:\.sql)?\s+import\s+[^\n]*\btext\b")


def _sources():
    files = sorted(APP_DIR.rglob("*.py"))
    assert files, "the backend source was not found"
    return [(path, path.read_text(encoding="utf-8")) for path in files]


def test_no_text_calls():
    offenders = [
        str(path)
        for path, source in _sources()
        if TEXT_CALL.search(source) or TEXT_IMPORT.search(source)
    ]
    assert offenders == []


def test_no_string_based_execute():
    offenders = [str(path) for path, source in _sources() if STRING_EXECUTE.search(source)]
    assert offenders == []


def test_the_patterns_catch_raw_sql_and_ignore_lookalikes():
    assert TEXT_CALL.search("conn.execute(text('select 1'))")
    assert TEXT_CALL.search("sqlalchemy.text('x')")
    assert not TEXT_CALL.search("with context(): pass")
    assert not TEXT_CALL.search("response.text")
    assert not TEXT_CALL.search("plain_text(x)")
    assert STRING_EXECUTE.search('cursor.execute("PRAGMA foreign_keys=ON")')
    assert STRING_EXECUTE.search("conn.exec_driver_sql('BEGIN')")
    assert not STRING_EXECUTE.search("conn.execute(select(deals))")
    assert TEXT_IMPORT.search("from sqlalchemy import select, text")
