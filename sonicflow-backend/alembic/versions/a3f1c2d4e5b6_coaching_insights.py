"""coaching insights: body metrics, extra scores, analysis status, session_insights

Revision ID: a3f1c2d4e5b6
Revises: e86798bcdc26
Create Date: 2026-10-06

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "a3f1c2d4e5b6"
down_revision: Union[str, None] = "e86798bcdc26"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

NEW_CATEGORIES = ("VOICE", "BODY_LANGUAGE", "HEAD_MOVEMENT", "GESTURES", "POSTURE")


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for value in NEW_CATEGORIES:
            op.execute(f"ALTER TYPE feedback_category ADD VALUE IF NOT EXISTS '{value}'")

    op.add_column("sessions", sa.Column("video_path", sa.String(), nullable=True))
    op.add_column("sessions", sa.Column("analysis_status", sa.String(length=20), nullable=True))
    op.add_column("sessions", sa.Column("analysis_error", sa.Text(), nullable=True))

    op.add_column("engagement_metrics", sa.Column("body_metrics", sa.JSON(), nullable=True))

    op.add_column("communication_scores", sa.Column("body_language_score", sa.Float(), nullable=True))
    op.add_column("communication_scores", sa.Column("content_score", sa.Float(), nullable=True))
    op.add_column("communication_scores", sa.Column("pace_score", sa.Float(), nullable=True))

    op.create_table(
        "session_insights",
        sa.Column("session_id", sa.UUID(), nullable=False),
        sa.Column("data", sa.JSON(), nullable=False),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["session_id"], ["sessions.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_session_insights_id"), "session_insights", ["id"], unique=False)
    op.create_index(op.f("ix_session_insights_session_id"), "session_insights", ["session_id"], unique=True)


def downgrade() -> None:
    op.drop_index(op.f("ix_session_insights_session_id"), table_name="session_insights")
    op.drop_index(op.f("ix_session_insights_id"), table_name="session_insights")
    op.drop_table("session_insights")
    op.drop_column("communication_scores", "pace_score")
    op.drop_column("communication_scores", "content_score")
    op.drop_column("communication_scores", "body_language_score")
    op.drop_column("engagement_metrics", "body_metrics")
    op.drop_column("sessions", "analysis_error")
    op.drop_column("sessions", "analysis_status")
    op.drop_column("sessions", "video_path")
    # Postgres cannot drop enum values; the extra feedback_category values remain.
