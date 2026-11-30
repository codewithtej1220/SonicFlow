import uuid

from sqlalchemy import CheckConstraint, Float, ForeignKey, Integer
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.mixins import TimestampedSoftDeleteMixin


class CommunicationScore(Base, TimestampedSoftDeleteMixin):
    """
    One row per completed session — the aggregated scoring summary computed
    once the session ends. 0-100 scale on every score field, enforced at the
    DB level as a sanity backstop in addition to API-level validation.
    """

    __tablename__ = "communication_scores"
    __table_args__ = (
        CheckConstraint("clarity_score BETWEEN 0 AND 100", name="ck_clarity_range"),
        CheckConstraint("confidence_score BETWEEN 0 AND 100", name="ck_confidence_range"),
        CheckConstraint("engagement_score BETWEEN 0 AND 100", name="ck_engagement_range"),
        CheckConstraint("overall_score BETWEEN 0 AND 100", name="ck_overall_range"),
    )

    session_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("sessions.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )
    clarity_score: Mapped[float] = mapped_column(Float, nullable=False)
    confidence_score: Mapped[float] = mapped_column(Float, nullable=False)
    engagement_score: Mapped[float] = mapped_column(Float, nullable=False)
    overall_score: Mapped[float] = mapped_column(Float, nullable=False)
    filler_word_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    words_per_minute: Mapped[float] = mapped_column(Float, nullable=False)
    body_language_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    content_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    pace_score: Mapped[float | None] = mapped_column(Float, nullable=True)

    session: Mapped["CommunicationSession"] = relationship(back_populates="communication_score")
