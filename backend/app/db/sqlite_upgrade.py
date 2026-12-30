import logging

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

logger = logging.getLogger("kori.sqlite_upgrade")

# Idempotent additive column migrations for existing local SQLite databases
SQLITE_ADD_COLUMNS: list[tuple[str, str, str]] = [
    # users
    ("users", "is_verified", "BOOLEAN NOT NULL DEFAULT 0"),
    ("users", "verified_at", "DATETIME"),
    ("users", "city", "VARCHAR(80)"),
    ("users", "default_address", "VARCHAR(400)"),
    ("users", "birth_date", "VARCHAR(16)"),
    ("users", "avatar_color", "VARCHAR(24) NOT NULL DEFAULT '#0066FF'"),
    ("users", "marketing_opt_in", "BOOLEAN NOT NULL DEFAULT 0"),
    ("users", "terms_accepted_at", "DATETIME"),
    # payments
    ("payments", "card_id", "INTEGER REFERENCES saved_cards(id) ON DELETE SET NULL"),
    ("payments", "card_brand", "VARCHAR(24)"),
    ("payments", "card_last4", "VARCHAR(4)"),
    ("payments", "masked_card", "VARCHAR(28)"),
    ("payments", "verification_code_id", "INTEGER REFERENCES verification_codes(id) ON DELETE SET NULL"),
    ("payments", "verification_signature", "VARCHAR(128)"),
    ("payments", "failure_reason", "VARCHAR(240)"),
    ("payments", "idempotency_key", "VARCHAR(128)"),
    ("payments", "verified_at", "DATETIME"),
    ("payments", "updated_at", "DATETIME"),
]


async def ensure_sqlite_columns(engine: AsyncEngine) -> None:
    async with engine.begin() as conn:
        for table, column, ddl in SQLITE_ADD_COLUMNS:
            info = await conn.execute(text(f"PRAGMA table_info({table})"))
            existing_cols = {row[1] for row in info.fetchall()}
            if column not in existing_cols:
                logger.info("SQLite migrate: adding %s.%s", table, column)
                await conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}"))
        # Create unique index on payments.idempotency_key if missing
        await conn.execute(
            text(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_idempotency_key "
                "ON payments(idempotency_key) WHERE idempotency_key IS NOT NULL"
            )
        )
