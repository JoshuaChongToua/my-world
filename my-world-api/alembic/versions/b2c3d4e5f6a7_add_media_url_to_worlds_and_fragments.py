"""add_media_url_to_worlds_and_fragments

Revision ID: b2c3d4e5f6a7
Revises: a1b2c3d4e5f6
Create Date: 2026-12-28 15:22:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b2c3d4e5f6a7"
down_revision: str | Sequence[str] | None = "a1b2c3d4e5f6"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("worlds", sa.Column("media_url", sa.String(length=255), nullable=True))
    op.add_column("fragments", sa.Column("media_url", sa.String(length=255), nullable=True))


def downgrade() -> None:
    op.drop_column("fragments", "media_url")
    op.drop_column("worlds", "media_url")
