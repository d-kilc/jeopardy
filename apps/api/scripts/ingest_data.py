"""Download the jwolle1/jeopardy_clue_dataset TSV and load it into SQLite.

Usage (from the repo root):

    pnpm data:ingest
    # or directly:
    uv run --project apps/api python apps/api/scripts/ingest_data.py [--url URL]

Produces apps/api/data/clues.db (~550k clues; the download is ~100 MB, so the
first run takes a minute or two). The data directory is gitignored.

Dataset column semantics (Jeopardy! convention): the TSV's ``answer`` column
is the clue shown to contestants; ``question`` is the correct response. We
store them as ``clue_text`` and ``correct_response`` to avoid the confusion.
"""

from __future__ import annotations

import argparse
import csv
import sqlite3
import sys
import urllib.error
import urllib.request
from collections.abc import Iterator
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from jeopardy_api.cleaning import clean_clue_text, unescape
from jeopardy_api.db import SCHEMA, db_path

CANDIDATE_URLS = [
    "https://raw.githubusercontent.com/jwolle1/jeopardy_clue_dataset/main/combined_season1-42.tsv",
    "https://raw.githubusercontent.com/jwolle1/jeopardy_clue_dataset/master/combined_season1-42.tsv",
]


def download(url: str, dest: Path) -> None:
    print(f"Downloading {url} ...")
    with urllib.request.urlopen(url) as response, dest.open("wb") as f:
        while chunk := response.read(1 << 20):
            f.write(chunk)
            print(f"\r  {dest.stat().st_size / 1e6:.0f} MB", end="", flush=True)
    print()


def fetch_tsv(url: str | None, dest: Path) -> None:
    urls = [url] if url else CANDIDATE_URLS
    for candidate in urls:
        try:
            download(candidate, dest)
            return
        except urllib.error.HTTPError as e:
            print(f"  {e.code} from {candidate}")
    raise SystemExit("Could not download the dataset from any known URL.")


def season_of(air_date: str) -> int | None:
    """Season from air date: seasons run September through July (S1 = 1984-85),
    with August off-air, so Sept-Dec starts a season and Jan-Jul ends one."""
    try:
        year, month = int(air_date[:4]), int(air_date[5:7])
    except (ValueError, IndexError):
        return None
    return year - 1983 if month >= 9 else year - 1984


def to_int(value: str) -> int | None:
    value = value.strip().replace("$", "").replace(",", "")
    if not value or value == "0":
        return None
    try:
        return int(value)
    except ValueError:
        return None


def load(tsv_path: Path, database: Path) -> int:
    database.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(database)
    conn.executescript(SCHEMA)
    count = 0

    def rows(reader: csv.DictReader[str]) -> Iterator[tuple[object, ...]]:
        for r in reader:
            if not (r.get("answer") and r.get("question")):
                continue
            # Dataset convention: "answer" is the clue read to contestants,
            # "question" is the correct response.
            clue_text = clean_clue_text(r["answer"].strip())
            if clue_text is None:
                continue
            air_date = r["air_date"].strip() or None
            yield (
                int(r["round"]),
                to_int(r["clue_value"]),
                to_int(r["daily_double_value"]),
                unescape(r["category"].strip()),
                unescape(r["comments"].strip()) or None,
                clue_text,
                unescape(r["question"].strip()),
                air_date,
                season_of(air_date) if air_date else None,
                r["notes"].strip() or None,
            )

    with tsv_path.open(newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f, delimiter="\t")
        cursor = conn.executemany(
            """INSERT INTO clues
               (round, value, daily_double_value, category, comments,
                clue_text, correct_response, air_date, season, notes)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            rows(reader),
        )
        count = cursor.rowcount
    conn.commit()

    sample = conn.execute("SELECT category, clue_text, correct_response FROM clues LIMIT 1")
    row = sample.fetchone()
    conn.close()
    print(f"Loaded {count:,} clues into {database}")
    if row:
        print(f"Sanity check — category: {row[0]!r}, clue: {row[1]!r}, response: {row[2]!r}")
    return count


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", help="Override the TSV download URL")
    parser.add_argument("--tsv", type=Path, help="Use an already-downloaded TSV instead")
    args = parser.parse_args()

    database = db_path()
    if args.tsv:
        tsv_path = args.tsv
    else:
        tsv_path = database.parent / "combined.tsv"
        database.parent.mkdir(parents=True, exist_ok=True)
        if tsv_path.exists():
            print(f"Reusing existing download at {tsv_path}")
        else:
            fetch_tsv(args.url, tsv_path)
    load(tsv_path, database)


if __name__ == "__main__":
    main()
