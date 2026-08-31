"""initial user data

Accounts, invites, and game history — the first tables that must outlive a
deploy (ADR 0004). The games tables mirror the web client's GameRecord
(apps/web/src/game/stats.ts) so importing local history on first sign-in is a
translation rather than a redesign. Per-category tallies are a child table
rather than JSON so category strength across games is one GROUP BY.

DDL is hand-written: there is no ORM metadata to autogenerate from, and the
CHECK constraints below are not something autogenerate would produce.

Revision ID: e3d5d213c97b
Revises:
Create Date: 2026-08-30 20:09:37.464296

"""

from collections.abc import Sequence

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "e3d5d213c97b"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    # auth_subject is the identity provider's `sub` claim (ADR 0005). Cognito
    # owns authentication; this row owns everything the application joins to.
    op.execute(
        """
        CREATE TABLE users (
            id            BIGSERIAL   PRIMARY KEY,
            auth_subject  TEXT        NOT NULL UNIQUE,
            email         TEXT,
            display_name  TEXT,
            created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
        )
        """
    )

    op.execute(
        """
        CREATE TABLE invites (
            code         TEXT        PRIMARY KEY,
            note         TEXT,
            created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
            expires_at   TIMESTAMPTZ,
            redeemed_at  TIMESTAMPTZ,
            redeemed_by  BIGINT      REFERENCES users(id) ON DELETE SET NULL,
            -- A redeemer implies a redemption. The reverse isn't required:
            -- deleting an account NULLs redeemed_by but the invite stays used,
            -- so the record of how someone got in survives the account.
            CONSTRAINT invites_redeemer_implies_redemption CHECK (
                redeemed_by IS NULL OR redeemed_at IS NOT NULL
            )
        )
        """
    )

    op.execute(
        """
        CREATE TABLE games (
            id            BIGSERIAL   PRIMARY KEY,
            user_id       BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            played_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
            mode          TEXT        NOT NULL,
            episode_date  DATE,
            score         INTEGER     NOT NULL,
            coryat        INTEGER     NOT NULL,
            right_count   INTEGER     NOT NULL DEFAULT 0,
            wrong_count   INTEGER     NOT NULL DEFAULT 0,
            passed_count  INTEGER     NOT NULL DEFAULT 0,
            CONSTRAINT games_mode_known CHECK (mode IN ('random', 'episode')),
            CONSTRAINT games_episode_date_matches_mode CHECK (
                (mode = 'episode') = (episode_date IS NOT NULL)
            )
        )
        """
    )
    op.execute("CREATE INDEX idx_games_user_played ON games (user_id, played_at DESC)")

    op.execute(
        """
        CREATE TABLE game_categories (
            game_id      BIGINT  NOT NULL REFERENCES games(id) ON DELETE CASCADE,
            category     TEXT    NOT NULL,
            right_count  INTEGER NOT NULL DEFAULT 0,
            total_count  INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (game_id, category),
            CONSTRAINT game_categories_right_within_total CHECK (
                right_count >= 0 AND right_count <= total_count
            )
        )
        """
    )
    op.execute("CREATE INDEX idx_game_categories_category ON game_categories (category)")


def downgrade() -> None:
    """Downgrade schema."""
    op.execute("DROP TABLE IF EXISTS game_categories")
    op.execute("DROP TABLE IF EXISTS games")
    op.execute("DROP TABLE IF EXISTS invites")
    op.execute("DROP TABLE IF EXISTS users")
