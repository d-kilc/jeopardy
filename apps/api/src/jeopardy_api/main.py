from __future__ import annotations

import os
from collections.abc import Awaitable, Callable

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from jeopardy_api import db
from jeopardy_api.routers import account, game
from jeopardy_api.schemas import HealthResponse

app = FastAPI(title="Jeopardy API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    # Local dev origins (Vite). Production is same-origin via CloudFront.
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def require_cloudfront(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    """When CLOUDFRONT_SECRET is set (production), reject requests that didn't
    come through CloudFront — the direct App Runner URL is not a front door.
    /api/health stays open for App Runner's own container health checks."""
    secret = os.environ.get("CLOUDFRONT_SECRET")
    if (
        secret
        and request.url.path != "/api/health"
        and request.headers.get("x-origin-verify") != secret
    ):
        return JSONResponse(status_code=403, content={"detail": "Forbidden"})
    return await call_next(request)


@app.middleware("http")
async def never_cache(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    """Mark every response uncacheable — errors included.

    Each answer depends on the caller's token, and the URL never says whose it
    is, so a cache keyed on the URL hands one person's answer to another. That
    is not hypothetical: a cached `/api/me` replayed "not a member" to an
    account's owner for days (2026-12-23). Registered last so it wraps the
    CloudFront check above and covers its 403 as well.
    """
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    return response


app.include_router(game.router)
app.include_router(account.router)


@app.get("/api/health")
def health() -> HealthResponse:
    count: int | None = None
    if db.database_exists():
        with db.connect() as conn:
            count = db.clue_count(conn)
    return HealthResponse(status="ok", clue_count=count)
