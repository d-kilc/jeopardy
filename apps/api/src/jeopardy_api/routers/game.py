from __future__ import annotations

import random
from typing import Any

from fastapi import APIRouter, Depends, HTTPException

from jeopardy_api import db, matching
from jeopardy_api.deps import member
from jeopardy_api.schemas import (
    AnswerCheckRequest,
    AnswerCheckResponse,
    Board,
    CategoryBoard,
    Clue,
    EpisodeInfo,
    FinalClue,
    SeasonInfo,
)

# The whole game is behind the invite gate (ADR 0007). Applying it at the
# router means a new endpoint is private by default — forgetting to add a
# dependency is the obvious way this would leak later.
router = APIRouter(prefix="/api", tags=["game"], dependencies=[Depends(member)])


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


@router.get("/seasons")
def get_seasons() -> list[SeasonInfo]:
    """All seasons with episode counts."""
    _require_db()
    with db.connect() as conn:
        rows = db.seasons(conn)
    return [
        SeasonInfo(
            season=row["season"],
            episodes=row["episodes"],
            first_aired=row["first_aired"],
            last_aired=row["last_aired"],
        )
        for row in rows
    ]


@router.get("/episodes")
def get_episodes(season: int) -> list[EpisodeInfo]:
    """Episodes of one season, by air date."""
    _require_db()
    with db.connect() as conn:
        rows = db.episodes(conn, season)
    if not rows:
        raise HTTPException(status_code=404, detail=f"No episodes for season {season}")
    # A full aired game is 61 clues (2 x 30 + Final); fewer means some clues
    # were unrevealed on air or dropped as media clues at ingest.
    return [
        EpisodeInfo(
            air_date=row["air_date"],
            clue_count=row["clue_count"],
            categories=row["categories"],
            complete=row["clue_count"] >= 61,
        )
        for row in rows
    ]


@router.get("/board")
def get_board(
    round: int = 1,
    categories: int = 6,
    clues_per_category: int = 5,
    era: db.Era = "all",
    seed: str | None = None,
    date: str | None = None,
) -> Board:
    """A board: random by default, or one aired episode's actual board.

    ``era`` filters random boards by air date (values doubled in late 2001).
    ``seed`` makes random boards reproducible — the basis of shareable games.
    ``date`` (YYYY-MM-DD) returns that episode's real board instead; it takes
    precedence over era/seed, and Daily Doubles come from the dataset's
    daily_double_value column rather than random placement.
    """
    _require_db()
    if round not in (1, 2):
        raise HTTPException(status_code=422, detail="round must be 1 or 2")
    if date is not None:
        with db.connect() as conn:
            groups = db.episode_board_categories(conn, round, date)
        if not groups:
            raise HTTPException(status_code=404, detail=f"No episode aired {date}")
        board = _build_board(round, groups)
        for category in board.categories:
            for clue in category.clues:
                clue.daily_double = clue.id in _episode_daily_doubles(groups)
        return board
    rng = _rng(seed, f"round{round}")
    with db.connect() as conn:
        groups = db.random_board_categories(conn, round, categories, clues_per_category, era, rng)
    board = _build_board(round, groups)
    _mark_daily_doubles(board, rng)
    return board


def _build_board(round_: int, groups: list[tuple[str, list[Any]]]) -> Board:
    return Board(
        round=round_,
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


def _episode_daily_doubles(groups: list[tuple[str, list[Any]]]) -> set[int]:
    """Clue ids the dataset marks as Daily Doubles (daily_double_value set)."""
    return {
        int(row["id"])
        for _, rows in groups
        for row in rows
        if row["daily_double_value"] is not None
    }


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
def get_final_clue(seed: str | None = None, date: str | None = None) -> FinalClue:
    """A Final Jeopardy! clue: random (seedable), or one episode's actual Final."""
    _require_db()
    with db.connect() as conn:
        if date is not None:
            row = db.episode_final_clue(conn, date)
            if row is None:
                raise HTTPException(status_code=404, detail=f"No Final Jeopardy! clue for {date}")
        else:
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
