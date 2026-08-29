from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from jeopardy_api import db
from jeopardy_api.routers import game
from jeopardy_api.schemas import HealthResponse

app = FastAPI(title="Jeopardy API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    # Local dev origins (Vite). Tighten when deployed.
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(game.router)


@app.get("/api/health")
def health() -> HealthResponse:
    count: int | None = None
    if db.database_exists():
        with db.connect() as conn:
            count = db.clue_count(conn)
    return HealthResponse(status="ok", clue_count=count)
