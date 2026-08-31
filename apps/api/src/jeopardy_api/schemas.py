from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field, model_validator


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


# --- accounts, invites, and history (ADRs 0004, 0005) ----------------------


class AccountResponse(BaseModel):
    """The signed-in account. Deliberately excludes the auth subject: it is an
    internal join key, not something a client needs."""

    email: str | None
    display_name: str | None
    created_at: datetime
    game_count: int


class RedeemInviteRequest(BaseModel):
    code: str = Field(min_length=1, max_length=128)


class CategoryStrengthResponse(BaseModel):
    category: str
    right: int
    total: int


class RecordedGameResponse(BaseModel):
    id: int


class CategoryTallyRequest(BaseModel):
    right: int = Field(ge=0)
    total: int = Field(ge=0)


class RecordGameRequest(BaseModel):
    """One finished game. Mirrors the web client's GameRecord so the local
    history import is a translation rather than a remapping."""

    mode: Literal["random", "episode"]
    episode_date: date | None = None
    score: int
    coryat: int
    right: int = Field(ge=0)
    wrong: int = Field(ge=0)
    passed: int = Field(ge=0)
    categories: dict[str, CategoryTallyRequest] = Field(default_factory=dict)
    played_at: datetime | None = Field(
        default=None,
        description="When the game was played; defaults to now. Set when importing local history.",
    )

    @model_validator(mode="after")
    def episode_date_matches_mode(self) -> RecordGameRequest:
        """Mirrors the games_episode_date_matches_mode CHECK constraint, so a
        bad request is a 422 with a clear message rather than a 500 from the
        database rejecting it."""
        if (self.mode == "episode") != (self.episode_date is not None):
            raise ValueError("episode games require episode_date; random games must omit it")
        return self

    @model_validator(mode="after")
    def tallies_are_consistent(self) -> RecordGameRequest:
        for name, tally in self.categories.items():
            if tally.right > tally.total:
                raise ValueError(f"category {name!r} has more right than total")
        return self


class GameHistoryResponse(BaseModel):
    id: int
    played_at: datetime
    mode: str
    episode_date: date | None
    score: int
    coryat: int
    right: int
    wrong: int
    passed: int
    categories: dict[str, CategoryStrengthResponse]
