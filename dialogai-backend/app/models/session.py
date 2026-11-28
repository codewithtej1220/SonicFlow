import enum
import uuid
from datetime import datetime

from sqlalchemy import DateTime, Enum, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.mixins import TimestampedSoftDeleteMixin


class SessionStatus(str, enum.Enum):
    CREATED = "created"
    ACTIVE = "active"
    COMPLETED = "completed"
    ABANDONED = "abandoned"


class CommunicationSession(Base, TimestampedSoftDeleteMixin):
    """
    One practice session. Created when the user picks a scenario, transitions
    to ACTIVE on /sessions/start, and to COMPLETED on /sessions/end — at which
    point downstream scoring/report generation is triggered.
    """

    __tablename__ = "sessions"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    scenario_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("scenarios.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    status: Mapped[SessionStatus] = mapped_column(
        Enum(SessionStatus, name="session_status"),
        default=SessionStatus.CREATED,
        nullable=False,
        index=True,
    )
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    video_path: Mapped[str | None] = mapped_column(String, nullable=True)  # Path to recorded video
    # pending -> processing -> done | failed. NULL = no recording was uploaded.
    analysis_status: Mapped[str | None] = mapped_column(String(20), nullable=True)
    analysis_error: Mapped[str | None] = mapped_column(Text, nullable=True)

    user: Mapped["User"] = relationship(back_populates="sessions")
    scenario: Mapped["Scenario"] = relationship(back_populates="sessions")
    transcripts: Mapped[list["Transcript"]] = relationship(
        back_populates="session", cascade="all, delete-orphan"
    )
    feedback_logs: Mapped[list["FeedbackLog"]] = relationship(
        back_populates="session", cascade="all, delete-orphan"
    )
    communication_score: Mapped["CommunicationScore | None"] = relationship(
        back_populates="session", cascade="all, delete-orphan", uselist=False
    )
    engagement_metrics: Mapped[list["EngagementMetric"]] = relationship(
        back_populates="session", cascade="all, delete-orphan"
    )
    report: Mapped["Report | None"] = relationship(
        back_populates="session", cascade="all, delete-orphan", uselist=False
    )
    insight: Mapped["SessionInsight | None"] = relationship(
        back_populates="session", cascade="all, delete-orphan", uselist=False
    )

    @property
    def scenario_type(self) -> str | None:
        return getattr(self.scenario.type, "value", self.scenario.type) if self.scenario else None
