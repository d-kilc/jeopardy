from __future__ import annotations

import random

from fastapi import APIRouter, HTTPException

from jeopardy_api import db, matching
from jeopardy_api.schemas import (
    AnswerCheckRequest,
    AnswerCheckResponse,
    Board,
    CategoryBoard,
    Clue,
    FinalClue,
)

router = APIRouter(prefix="/api", tags=["game"])


def _require_db() -> None:
    if not db.database_exists():
        raise HTTPException(
            status_code=503,
            detail="Clue database not found. Run `pnpm data:ingest` to build it.",
        )


def _rng(seed: str | None, salt: str) -> random.Random:
    """Seeded generator when a seed is given (mixed with a salt so round 1,
    round 2, and final draw differently), otherwise a fresh random one."""
    return random.Random(f"{seed}:{salt}") if seed else random.Random()


@router.get("/board")
def get_board(
    round: int = 1,
    categories: int = 6,
    clues_per_category: int = 5,
    era: db.Era = "all",
    seed: str | None = None,
) -> Board:
    """A random board: N categories with their clues, ordered by value.

    ``era`` filters by air date (values doubled in late 2001, so mixed-era
    boards have mismatched value scales). ``seed`` makes the board (and its
    Daily Double placement) reproducible — the basis of shareable boards.
    """
    _require_db()
    if round not in (1, 2):
        raise HTTPException(status_code=422, detail="round must be 1 or 2")
    rng = _rng(seed, f"round{round}")
    with db.connect() as conn:
        groups = db.random_board_categories(conn, round, categories, clues_per_category, era, rng)
    board = Board(
        round=round,
        categories=[
            CategoryBoard(
                category=category,
                clues=[
                    Clue(
                        id=row["id"],
                        round=row["round"],
                        value=row["value"],
                        category=row["category"],
                        comments=row["comments"],
                        clue_text=row["clue_text"],
                        air_date=row["air_date"],
                    )
                    for row in rows
                ],
            )
            for category, rows in groups
        ],
    )
    _mark_daily_doubles(board, rng)
    return board


def _mark_daily_doubles(board: Board, rng: random.Random) -> None:
    """One Daily Double in round 1, two (in distinct categories) in round 2.

    Like the show, never in the top (cheapest) row.
    """
    eligible = [c for c in board.categories if len(c.clues) > 1]
    if not eligible:
        return
    count = 1 if board.round == 1 else 2
    for category in rng.sample(eligible, min(count, len(eligible))):
        rng.choice(category.clues[1:]).daily_double = True


@router.get("/final")
def get_final_clue(seed: str | None = None) -> FinalClue:
    """A random Final Jeopardy! clue (round 3); seeded when ``seed`` is given."""
    _require_db()
    with db.connect() as conn:
        row = db.random_final_clue(conn, _rng(seed, "final"))
    if row is None:
        raise HTTPException(status_code=503, detail="No Final Jeopardy! clues in the database.")
    return FinalClue(
        id=row["id"],
        category=row["category"],
        comments=row["comments"],
        clue_text=row["clue_text"],
    )


@router.post("/check-answer")
def check_answer(request: AnswerCheckRequest) -> AnswerCheckResponse:
    """Judge a guess against a clue's correct response using fuzzy matching."""
    _require_db()
    with db.connect() as conn:
        row = db.get_clue(conn, request.clue_id)
    if row is None:
        raise HTTPException(status_code=404, detail=f"Clue {request.clue_id} not found")
    correct_response = str(row["correct_response"])
    similarity = matching.score(request.guess, correct_response)
    return AnswerCheckResponse(
        correct=similarity >= matching.DEFAULT_THRESHOLD,
        score=round(similarity, 1),
        correct_response=correct_response,
    )
