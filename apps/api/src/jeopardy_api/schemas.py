from __future__ import annotations

from pydantic import BaseModel, Field


class Clue(BaseModel):
    id: int
    round: int = Field(description="1 = Jeopardy!, 2 = Double Jeopardy!, 3 = Final Jeopardy!")
    value: int | None = Field(description="Board value in dollars; null for Final Jeopardy!")
    category: str
    comments: str | None = None
    clue_text: str = Field(description="The clue read to the contestant")
    air_date: str | None = None
    # MVP tradeoff: the flag is visible to a devtools user. Hiding it properly
    # requires server-side game sessions (see backlog, Phase 3 groundwork).
    daily_double: bool = False


class FinalClue(BaseModel):
    id: int
    category: str
    comments: str | None = None
    clue_text: str


class CategoryBoard(BaseModel):
    category: str
    clues: list[Clue]


class Board(BaseModel):
    round: int
    categories: list[CategoryBoard]


class SeasonInfo(BaseModel):
    season: int
    episodes: int
    first_aired: str
    last_aired: str


class EpisodeInfo(BaseModel):
    air_date: str
    clue_count: int
    categories: int
    complete: bool = Field(
        description="True when all 61 clues survived (unrevealed/media clues can be missing)"
    )


class AnswerCheckRequest(BaseModel):
    clue_id: int
    guess: str


class AnswerCheckResponse(BaseModel):
    correct: bool
    score: float = Field(description="Similarity score 0-100")
    correct_response: str


class HealthResponse(BaseModel):
    status: str
    clue_count: int | None = None
