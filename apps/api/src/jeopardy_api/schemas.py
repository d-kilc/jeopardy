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


class CategoryBoard(BaseModel):
    category: str
    clues: list[Clue]


class Board(BaseModel):
    round: int
    categories: list[CategoryBoard]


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
