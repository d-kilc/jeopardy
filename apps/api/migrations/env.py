"""Alembic environment.

The URL comes from ``DATABASE_URL`` rather than alembic.ini so migrations use
exactly the same configuration as the running API, and no credentials sit in a
tracked file. There is no ORM metadata to autogenerate from (ADR 0004) —
migrations are hand-written SQL.
"""

from __future__ import annotations

import os
from logging.config import fileConfig

from alembic import context
from sqlalchemy import engine_from_config, pool

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

_url = os.environ.get("DATABASE_URL")
if not _url:
    raise RuntimeError("DATABASE_URL must be set to run migrations")

# Alembic drives SQLAlchemy, which defaults a bare postgresql:// URL to
# psycopg2 — we use psycopg 3. Naming the driver here means one DATABASE_URL
# works for both the app (psycopg directly) and migrations.
if _url.startswith("postgresql://"):
    _url = _url.replace("postgresql://", "postgresql+psycopg://", 1)
elif _url.startswith("postgres://"):
    _url = _url.replace("postgres://", "postgresql+psycopg://", 1)

# Escape % so ConfigParser interpolation doesn't eat percent-encoded passwords.
config.set_main_option("sqlalchemy.url", _url.replace("%", "%%"))

target_metadata = None


def run_migrations_offline() -> None:
    context.configure(
        url=config.get_main_option("sqlalchemy.url"),
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )
    with connectable.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
