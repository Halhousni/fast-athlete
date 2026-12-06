"""The store has to open a database written by an older version.

Production carried a results table from before the engine version was recorded.
`CREATE TABLE IF NOT EXISTS` left it alone, so every save failed on an insert of
a column that did not exist. These tests build the old shapes on purpose.
"""
import os
import sqlite3
import sys

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'app'))

from store import Store  # noqa: E402


def old_results_db(path: str, with_engine: bool) -> None:
    """A database as an earlier release left it."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    conn = sqlite3.connect(path)
    conn.executescript('''
        CREATE TABLE profiles(
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL COLLATE NOCASE UNIQUE,
          pin_hash TEXT, pin_salt TEXT, created_at TEXT NOT NULL);
        CREATE TABLE results(
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
          ts TEXT NOT NULL, avg_score REAL, status TEXT, detail TEXT
          %s);
    ''' % (', engine TEXT' if with_engine else ''))
    conn.execute("INSERT INTO profiles(name, created_at) VALUES('athlete', '2026-01-01T00:00:00Z')")
    conn.commit()
    conn.close()


def test_a_saved_result_survives_a_database_without_the_engine_column(tmp_path):
    db = os.path.join(str(tmp_path), 'fast.db')
    old_results_db(db, with_engine=False)

    store = Store(str(tmp_path))          # opening must migrate in place
    columns = {row[1] for row in sqlite3.connect(db).execute('PRAGMA table_info(results)')}
    assert 'engine' in columns

    profile = store.accounts()[0] if hasattr(store, 'accounts') else {'id': 1}
    store.save_result(profile['id'], 62.0, 'amber', {'results': []}, 'wsstpy-0.1.0')

    rows = store.history(profile['id'])
    assert len(rows) == 1
    assert rows[0]['status'] == 'amber'


def test_opening_twice_is_harmless(tmp_path):
    db = os.path.join(str(tmp_path), 'fast.db')
    old_results_db(db, with_engine=False)
    Store(str(tmp_path))
    Store(str(tmp_path))
    columns = [row[1] for row in sqlite3.connect(db).execute('PRAGMA table_info(results)')]
    assert columns.count('engine') == 1


def test_an_existing_engine_column_and_rows_are_kept(tmp_path):
    db = os.path.join(str(tmp_path), 'fast.db')
    old_results_db(db, with_engine=True)
    conn = sqlite3.connect(db)
    conn.execute("INSERT INTO results(profile_id, ts, avg_score, status, detail, engine) "
                 "VALUES(1, '2026-01-02T00:00:00Z', 80, 'green', '{}', 'wsstpy-0.1.0')")
    conn.commit()
    conn.close()

    store = Store(str(tmp_path))
    rows = store.history(1)
    assert len(rows) == 1
    assert rows[0]['status'] == 'green'
