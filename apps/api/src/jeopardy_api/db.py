"""SQLite access for the clue database.

The database is produced by ``scripts/ingest_data.py`` from the
jwolle1/jeopardy_clue_dataset TSV files and lives at ``apps/api/data/clues.db``
(configurable via the ``JEOPARDY_DB_PATH`` environment variable).
"""

from __future__ import annotations

import os
import random
import sqlite3
from pathlib import Path
from typing import Literal

DEFAULT_DB_PATH = Path(__file__).resolve().parents[2] / "data" / "clues.db"

SCHEMA = """
CREATE TABLE IF NOT EXISTS clues (
    id INTEGER PRIMARY KEY,
    round INTEGER NOT NULL,
    value INTEGER,
    daily_double_value INTEGER,
    category TEXT NOT NULL,
    comments TEXT,
    clue_text TEXT NOT NULL,
    correct_response TEXT NOT NULL,
    air_date TEXT,
    notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_clues_category ON clues(category);
CREATE INDEX IF NOT EXISTS idx_clues_round ON clues(round);
"""


def db_path() -> Path:
    return Path(os.environ.get("JEOPARDY_DB_PATH", DEFAULT_DB_PATH))


def connect(path: Path | None = None) -> sqlite3.Connection:
    conn = sqlite3.connect(path or db_path())
    conn.row_factory = sqlite3.Row
    return conn


def database_exists() -> bool:
    return db_path().exists()


def clue_count(conn: sqlite3.Connection) -> int:
    row = conn.execute("SELECT COUNT(*) AS n FROM clues").fetchone()
    return int(row["n"])


# Clue values doubled on this air date; boards from before it feel "cheap".
ERA_CUTOFF = "2001-11-26"

Era = Literal["all", "modern", "classic"]


def _era_filter(era: Era) -> tuple[str, tuple[str, ...]]:
    if era == "modern":
        return " AND air_date >= ?", (ERA_CUTOFF,)
    if era == "classic":
        return " AND air_date < ?", (ERA_CUTOFF,)
    return "", ()


def random_final_clue(conn: sqlite3.Connection, rng: random.Random) -> sqlite3.Row | None:
    ids = conn.execute("SELECT id FROM clues WHERE round = 3 ORDER BY id").fetchall()
    if not ids:
        return None
    chosen = rng.choice(ids)["id"]
    return get_clue(conn, int(chosen))


def get_clue(conn: sqlite3.Connection, clue_id: int) -> sqlite3.Row | None:
    row: sqlite3.Row | None = conn.execute(
        "SELECT * FROM clues WHERE id = ?", (clue_id,)
    ).fetchone()
    return row


def random_board_categories(
    conn: sqlite3.Connection,
    round_: int,
    n_categories: int,
    clues_per_category: int,
    era: Era,
    rng: random.Random,
) -> list[tuple[str, list[sqlite3.Row]]]:
    """Pick random categories that have at least ``clues_per_category`` clues.

    Categories are sampled per (category, air_date) pairing so the five clues
    in a category actually belong together and ramp in difficulty. Sampling
    runs through ``rng`` so a seeded generator reproduces the same board.
    """
    era_sql, era_params = _era_filter(era)
    candidates = conn.execute(
        f"""
        SELECT category, air_date FROM clues
        WHERE round = ? AND value IS NOT NULL{era_sql}
        GROUP BY category, air_date
        HAVING COUNT(*) >= ?
        ORDER BY category, air_date
        """,
        (round_, *era_params, clues_per_category),
    ).fetchall()
    groups = rng.sample(candidates, min(n_categories, len(candidates)))
    board: list[tuple[str, list[sqlite3.Row]]] = []
    for group in groups:
        clues = conn.execute(
            """
            SELECT * FROM clues
            WHERE round = ? AND category = ? AND air_date IS ? AND value IS NOT NULL
            ORDER BY value ASC LIMIT ?
            """,
            (round_, group["category"], group["air_date"], clues_per_category),
        ).fetchall()
        board.append((str(group["category"]), clues))
    return board
