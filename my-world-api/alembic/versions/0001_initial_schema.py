"""initial schema

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-28 09:25:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0001_initial_schema"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "worlds",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("slug", sa.String(length=100), nullable=False),
        sa.Column("title", sa.String(length=150), nullable=False),
        sa.Column("subtitle", sa.String(length=255), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_worlds_id"), "worlds", ["id"], unique=False)
    op.create_index(op.f("ix_worlds_slug"), "worlds", ["slug"], unique=True)

    op.create_table(
        "fragments",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("slug", sa.String(length=150), nullable=False),
        sa.Column("description", sa.String(length=255), nullable=True),
        sa.Column("world_id", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["world_id"], ["worlds.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_fragments_id"), "fragments", ["id"], unique=False)
    op.create_index(op.f("ix_fragments_world_id"), "fragments", ["world_id"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_fragments_world_id"), table_name="fragments")
    op.drop_index(op.f("ix_fragments_id"), table_name="fragments")
    op.drop_table("fragments")

    op.drop_index(op.f("ix_worlds_slug"), table_name="worlds")
    op.drop_index(op.f("ix_worlds_id"), table_name="worlds")
    op.drop_table("worlds")
