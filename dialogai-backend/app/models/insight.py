import uuid

from sqlalchemy import JSON, ForeignKey
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.mixins import TimestampedSoftDeleteMixin


class SessionInsight(Base, TimestampedSoftDeleteMixin):
    """
    The detailed analysis payload for one session: filler breakdown and
    timeline, pace timeline, voice metrics, body-language summary, scenario
    rubric, sentence rewrites, and drills.

    Stored as one JSON document because it is always read whole by the
    analytics page and its shape evolves faster than the core score columns.
    """

    __tablename__ = "session_insights"

    session_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("sessions.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )
    data: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)

    session: Mapped["CommunicationSession"] = relationship(back_populates="insight")
