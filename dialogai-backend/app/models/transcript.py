import enum
import uuid

from sqlalchemy import Enum, Float, ForeignKey, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.mixins import TimestampedSoftDeleteMixin


class SpeakerType(str, enum.Enum):
    USER = "user"
    AI_COACH = "ai_coach"


class Transcript(Base, TimestampedSoftDeleteMixin):
    """
    A single utterance/segment. Populated incrementally by the speech
    pipeline (Whisper) during a live session, one row per recognized chunk,
    so the transcript can be replayed in order via `sequence`.
    """

    __tablename__ = "transcripts"

    session_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("sessions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    speaker: Mapped[SpeakerType] = mapped_column(
        Enum(SpeakerType, name="speaker_type"), nullable=False
    )
    sequence: Mapped[int] = mapped_column(nullable=False)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    start_offset_seconds: Mapped[float] = mapped_column(Float, nullable=False)
    end_offset_seconds: Mapped[float] = mapped_column(Float, nullable=False)
    confidence: Mapped[float | None] = mapped_column(Float, nullable=True)

    session: Mapped["CommunicationSession"] = relationship(back_populates="transcripts")
