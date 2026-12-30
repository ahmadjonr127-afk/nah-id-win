"""Initial schema for KORI.UZ Marketplace (PostgreSQL 16 + SQLite compatible).

Revision ID: 0001_initial
Revises:
Create Date: 2026-12-28 15:30:00
"""
from typing import Sequence, Union

from alembic import op
from app.db.session import Base
from app import models  # noqa: F401

revision: str = "0001_initial"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")
    Base.metadata.create_all(bind=bind)


def downgrade() -> None:
    bind = op.get_bind()
    Base.metadata.drop_all(bind=bind)
