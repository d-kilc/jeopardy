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


@router.get("/board")
def get_board(round: int = 1, categories: int = 6, clues_per_category: int = 5) -> Board:
    """A random board: N categories with their clues, ordered by value."""
    _require_db()
    if round not in (1, 2):
        raise HTTPException(status_code=422, detail="round must be 1 or 2")
    with db.connect() as conn:
        groups = db.random_board_categories(conn, round, categories, clues_per_category)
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
    _mark_daily_doubles(board)
    return board


def _mark_daily_doubles(board: Board) -> None:
    """One Daily Double in round 1, two (in distinct categories) in round 2.

    Like the show, never in the top (cheapest) row.
    """
    eligible = [c for c in board.categories if len(c.clues) > 1]
    if not eligible:
        return
    count = 1 if board.round == 1 else 2
    for category in random.sample(eligible, min(count, len(eligible))):
        random.choice(category.clues[1:]).daily_double = True


@router.get("/final")
def get_final_clue() -> FinalClue:
    """A random Final Jeopardy! clue (round 3)."""
    _require_db()
    with db.connect() as conn:
        row = db.random_final_clue(conn)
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
