import uuid

from sqlalchemy import JSON, Boolean, Float, ForeignKey, String
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.mixins import TimestampedSoftDeleteMixin


class EngagementMetric(Base, TimestampedSoftDeleteMixin):
    """
    A time-series sample from the computer-vision pipeline (eye contact,
    head pose, expression). Sampled periodically (e.g. every 2s) during a
    live session rather than per-frame, to keep row volume manageable.
    """

    __tablename__ = "engagement_metrics"

    session_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("sessions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    timestamp_offset_seconds: Mapped[float] = mapped_column(Float, nullable=False)
    eye_contact_detected: Mapped[bool] = mapped_column(Boolean, nullable=False)
    attention_score: Mapped[float] = mapped_column(Float, nullable=False)  # 0-100
    facial_expression: Mapped[str] = mapped_column(String(30), nullable=False)
    head_pose_yaw: Mapped[float | None] = mapped_column(Float, nullable=True)
    head_pose_pitch: Mapped[float | None] = mapped_column(Float, nullable=True)
    # Richer face/pose metrics (head movement, posture, gestures, fidgeting…).
    # JSON so new browser-side signals don't need a migration each time.
    body_metrics: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    session: Mapped["CommunicationSession"] = relationship(back_populates="engagement_metrics")
