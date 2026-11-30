import enum
import uuid

from sqlalchemy import Enum, Float, ForeignKey, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.mixins import TimestampedSoftDeleteMixin


class FeedbackCategory(str, enum.Enum):
    FILLER_WORDS = "filler_words"
    SPEAKING_PACE = "speaking_pace"
    CLARITY = "clarity"
    EYE_CONTACT = "eye_contact"
    KNOWLEDGE_GAP = "knowledge_gap"
    GENERAL = "general"
    VOICE = "voice"
    BODY_LANGUAGE = "body_language"
    HEAD_MOVEMENT = "head_movement"
    GESTURES = "gestures"
    POSTURE = "posture"


class FeedbackSeverity(str, enum.Enum):
    INFO = "info"
    WARNING = "warning"
    POSITIVE = "positive"


class FeedbackLog(Base, TimestampedSoftDeleteMixin):
    """One real-time feedback event, e.g. 'Too many filler words.'"""

    __tablename__ = "feedback_logs"

    session_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("sessions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    category: Mapped[FeedbackCategory] = mapped_column(
        Enum(FeedbackCategory, name="feedback_category"), nullable=False, index=True
    )
    severity: Mapped[FeedbackSeverity] = mapped_column(
        Enum(FeedbackSeverity, name="feedback_severity"), nullable=False
    )
    message: Mapped[str] = mapped_column(Text, nullable=False)
    timestamp_offset_seconds: Mapped[float] = mapped_column(Float, nullable=False)
    source_module: Mapped[str] = mapped_column(String(50), nullable=False)

    session: Mapped["CommunicationSession"] = relationship(back_populates="feedback_logs")
