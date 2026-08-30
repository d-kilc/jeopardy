import sqlite3
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from jeopardy_api.db import SCHEMA
from jeopardy_api.main import app

CLUES = [
    # (round, value, category, clue_text, correct_response, air_date)
    (1, 200, "PRESIDENTS", "He was the 16th U.S. president", "Abraham Lincoln", "2005-01-01"),
    (1, 400, "PRESIDENTS", "First U.S. president", "George Washington", "2005-01-01"),
    (1, 200, "SCIENCE", "Symbol Fe", "iron", "2005-01-01"),
    (2, 800, "OPERA", "Composer of Aida", "Verdi", "2005-01-01"),
    (
        3,
        None,
        "WORLD RIVERS",
        "River mentioned most often in the Bible",
        "the Jordan",
        "2001-01-01",
    ),
    (1, 100, "OLD TIMES", "A classic-era clue", "the answer", "1990-01-01"),
    (1, 200, "OLD TIMES", "Another classic-era clue", "the answer", "1990-01-01"),
]


def _season_of(air_date: str) -> int:
    year, month = int(air_date[:4]), int(air_date[5:7])
    return year - 1983 if month >= 9 else year - 1984


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    db_file = tmp_path / "clues.db"
    conn = sqlite3.connect(db_file)
    conn.executescript(SCHEMA)
    for round_, value, category, clue_text, response, air_date in CLUES:
        conn.execute(
            """INSERT INTO clues
               (round, value, category, clue_text, correct_response, air_date, season,
                daily_double_value)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                round_,
                value,
                category,
                clue_text,
                response,
                air_date,
                _season_of(air_date),
                # Mark the $400 PRESIDENTS clue as the episode's Daily Double.
                1000 if clue_text == "First U.S. president" else None,
            ),
        )
    conn.commit()
    conn.close()
    monkeypatch.setenv("JEOPARDY_DB_PATH", str(db_file))
    with TestClient(app) as test_client:
        yield test_client


def test_health(client: TestClient) -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["clue_count"] == len(CLUES)


def test_check_answer_correct_with_fuzzy_input(client: TestClient) -> None:
    response = client.post("/api/check-answer", json={"clue_id": 1, "guess": "who is lincoln?"})
    assert response.status_code == 200
    body = response.json()
    assert body["correct"] is True
    assert body["correct_response"] == "Abraham Lincoln"


def test_check_answer_wrong(client: TestClient) -> None:
    response = client.post("/api/check-answer", json={"clue_id": 1, "guess": "George Washington"})
    assert response.status_code == 200
    assert response.json()["correct"] is False


def test_check_answer_missing_clue(client: TestClient) -> None:
    response = client.post("/api/check-answer", json={"clue_id": 999, "guess": "x"})
    assert response.status_code == 404


def test_board(client: TestClient) -> None:
    response = client.get(
        "/api/board", params={"round": 1, "categories": 1, "clues_per_category": 2, "era": "modern"}
    )
    assert response.status_code == 200
    board = response.json()
    assert board["round"] == 1
    assert board["categories"][0]["category"] == "PRESIDENTS"
    values = [c["value"] for c in board["categories"][0]["clues"]]
    assert values == sorted(values)
    # correct_response must never leak to the client via the board endpoint
    assert "correct_response" not in board["categories"][0]["clues"][0]


def test_board_marks_one_daily_double_off_top_row(client: TestClient) -> None:
    response = client.get(
        "/api/board", params={"round": 1, "categories": 1, "clues_per_category": 2, "era": "modern"}
    )
    clues = response.json()["categories"][0]["clues"]
    flags = [c["daily_double"] for c in clues]
    assert flags == [False, True]  # never the cheapest clue


def test_era_filter(client: TestClient) -> None:
    def categories(era: str) -> list[str]:
        response = client.get(
            "/api/board",
            params={"round": 1, "categories": 6, "clues_per_category": 2, "era": era},
        )
        return [c["category"] for c in response.json()["categories"]]

    assert set(categories("all")) == {"PRESIDENTS", "OLD TIMES"}
    assert categories("modern") == ["PRESIDENTS"]
    assert categories("classic") == ["OLD TIMES"]


def test_seeded_board_is_deterministic(client: TestClient) -> None:
    params = {"round": 1, "categories": 1, "clues_per_category": 2, "seed": "abc"}
    first = client.get("/api/board", params=params).json()
    second = client.get("/api/board", params=params).json()
    assert first == second


def test_seeded_final_is_deterministic(client: TestClient) -> None:
    first = client.get("/api/final", params={"seed": "abc"}).json()
    second = client.get("/api/final", params={"seed": "abc"}).json()
    assert first == second


def test_seasons_and_episodes(client: TestClient) -> None:
    seasons = client.get("/api/seasons").json()
    assert {s["season"] for s in seasons} == {6, 17, 21}  # 1990-01, 2001-01, 2005-01
    s21 = next(s for s in seasons if s["season"] == 21)
    assert s21["episodes"] == 1

    episodes = client.get("/api/episodes", params={"season": 21}).json()
    assert episodes == [
        {"air_date": "2005-01-01", "clue_count": 4, "categories": 2, "complete": False}
    ]
    assert client.get("/api/episodes", params={"season": 99}).status_code == 404


def test_episode_board_uses_real_daily_double(client: TestClient) -> None:
    board = client.get("/api/board", params={"round": 1, "date": "2005-01-01"}).json()
    assert [c["category"] for c in board["categories"]] == ["PRESIDENTS", "SCIENCE"]
    dd_flags = {
        clue["clue_text"]: clue["daily_double"]
        for category in board["categories"]
        for clue in category["clues"]
    }
    assert dd_flags["First U.S. president"] is True
    assert dd_flags["He was the 16th U.S. president"] is False
    # Round 2 of the same episode
    round2 = client.get("/api/board", params={"round": 2, "date": "2005-01-01"}).json()
    assert round2["categories"][0]["category"] == "OPERA"
    assert client.get("/api/board", params={"round": 1, "date": "1999-12-31"}).status_code == 404


def test_episode_final(client: TestClient) -> None:
    final = client.get("/api/final", params={"date": "2001-01-01"}).json()
    assert final["category"] == "WORLD RIVERS"
    assert client.get("/api/final", params={"date": "2005-01-01"}).status_code == 404


def test_final_clue(client: TestClient) -> None:
    response = client.get("/api/final")
    assert response.status_code == 200
    body = response.json()
    assert body["category"] == "WORLD RIVERS"
    assert "correct_response" not in body
    # judging works against the final clue too
    check = client.post(
        "/api/check-answer", json={"clue_id": body["id"], "guess": "what is the jordan"}
    )
    assert check.json()["correct"] is True


def test_missing_database_returns_503(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.setenv("JEOPARDY_DB_PATH", str(tmp_path / "nope.db"))
    with TestClient(app) as test_client:
        response = test_client.get("/api/board")
    assert response.status_code == 503


def test_cloudfront_origin_guard(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CLOUDFRONT_SECRET", "sekrit")
    # Without the header: rejected (except health).
    assert client.get("/api/seasons").status_code == 403
    assert client.get("/api/health").status_code == 200
    # With the header: allowed.
    ok = client.get("/api/seasons", headers={"x-origin-verify": "sekrit"})
    assert ok.status_code == 200
