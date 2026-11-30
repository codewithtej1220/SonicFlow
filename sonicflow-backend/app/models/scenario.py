import enum

from sqlalchemy import String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.mixins import TimestampedSoftDeleteMixin


class ScenarioType(str, enum.Enum):
    PRESENTATION_PRACTICE = "presentation_practice"
    INTERVIEW_SIMULATION = "interview_simulation"
    GROUP_DISCUSSION = "group_discussion"
    CASUAL_CONVERSATION = "casual_conversation"
    PUBLIC_SPEAKING = "public_speaking"
    MEETING_SIMULATION = "meeting_simulation"


class Scenario(Base, TimestampedSoftDeleteMixin):
    __tablename__ = "scenarios"

    type: Mapped[ScenarioType] = mapped_column(
        String(50), unique=True, index=True, nullable=False
    )
    display_name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)

    sessions: Mapped[list["CommunicationSession"]] = relationship(back_populates="scenario")
