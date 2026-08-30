# Self-contained API image: code + the clue database baked in at build time
# (see ADR 0002). Build from the repo root:
#   docker build -t jeopardy-api -f apps/api/Dockerfile apps/api

FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim AS data
WORKDIR /build
# Only what the ingest needs, so this expensive layer (an ~80 MB download)
# stays cached unless ingest-relevant code changes.
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY src/jeopardy_api/__init__.py src/jeopardy_api/db.py src/jeopardy_api/cleaning.py src/jeopardy_api/
COPY scripts/ingest_data.py scripts/
RUN uv run --no-sync python scripts/ingest_data.py

FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim AS runtime
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY src/ src/
RUN uv sync --frozen --no-dev
COPY --from=data /build/data/clues.db /app/data/clues.db
ENV JEOPARDY_DB_PATH=/app/data/clues.db
EXPOSE 8000
CMD ["uv", "run", "--no-sync", "uvicorn", "jeopardy_api.main:app", "--host", "0.0.0.0", "--port", "8000"]
