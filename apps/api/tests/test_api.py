import sqlite3
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from jeopardy_api.db import SCHEMA
from jeopardy_api.main import app

CLUES = [
    # (round, value, category, clue_text, correct_response, air_date)
    (1, 200, "PRESIDENTS", "He was the 16th U.S. president", "Abraham Lincoln", "2001-01-01"),
    (1, 400, "PRESIDENTS", "First U.S. president", "George Washington", "2001-01-01"),
    (
        3,
        None,
        "WORLD RIVERS",
        "River mentioned most often in the Bible",
        "the Jordan",
        "2001-01-01",
    ),
]


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    db_file = tmp_path / "clues.db"
    conn = sqlite3.connect(db_file)
    conn.executescript(SCHEMA)
    for round_, value, category, clue_text, response, air_date in CLUES:
        conn.execute(
            """INSERT INTO clues (round, value, category, clue_text, correct_response, air_date)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (round_, value, category, clue_text, response, air_date),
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
        "/api/board", params={"round": 1, "categories": 1, "clues_per_category": 2}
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
        "/api/board", params={"round": 1, "categories": 1, "clues_per_category": 2}
    )
    clues = response.json()["categories"][0]["clues"]
    flags = [c["daily_double"] for c in clues]
    assert flags == [False, True]  # never the cheapest clue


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
