import uuid
from datetime import datetime

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class BodyMetricsIn(BaseModel):
    """
    Richer face + pose signals averaged over one ~2 s window in the browser.
    Every field is optional: pose metrics are absent when the shoulders and
    hands aren't in frame.
    """
    face_present: float | None = Field(None, ge=0, le=1)
    head_movement: float | None = Field(None, ge=0, le=720)   # deg/s
    nods: int | None = Field(None, ge=0, le=50)
    shakes: int | None = Field(None, ge=0, le=50)
    roll: float | None = Field(None, ge=-90, le=90)
    looking_down: float | None = Field(None, ge=0, le=1)
    smile: float | None = Field(None, ge=0, le=1)
    blink_rate: float | None = Field(None, ge=0, le=200)      # blinks/min
    body_visible: float | None = Field(None, ge=0, le=1)
    posture: float | None = Field(None, ge=0, le=100)
    slouch: float | None = Field(None, ge=0, le=1)
    shoulder_tilt: float | None = Field(None, ge=-90, le=90)
    gesture: float | None = Field(None, ge=0, le=1)
    fidget: float | None = Field(None, ge=0, le=1)
    face_touch: int | None = Field(None, ge=0, le=50)
    arms_crossed: float | None = Field(None, ge=0, le=1)
    sway: float | None = Field(None, ge=0, le=1)


class EngagementSampleIn(BaseModel):
    """
    One CV sample sent from the browser MediaPipe pipeline.
    Sent every ~2 seconds during an active session.
    """
    timestamp_offset_seconds: float = Field(ge=0)
    eye_contact_detected: bool
    attention_score: float = Field(ge=0, le=100)
    facial_expression: str = Field(max_length=30)
    head_pose_yaw: float | None = None    # degrees, negative = looking left
    head_pose_pitch: float | None = None  # degrees, negative = looking down
    body_metrics: BodyMetricsIn | None = None


LiveCategory = Literal[
    "filler_words", "speaking_pace", "clarity", "eye_contact", "general",
    "voice", "body_language", "head_movement", "gestures", "posture",
]


class LiveEventIn(BaseModel):
    """A caution/praise alert raised by the browser's live coach."""
    category: LiveCategory
    severity: Literal["info", "warning", "positive"]
    message: str = Field(min_length=1, max_length=300)
    timestamp_offset_seconds: float = Field(ge=0, le=6 * 3600)


class LiveEventsIn(BaseModel):
    events: list[LiveEventIn] = Field(max_length=50)


class EngagementSampleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    session_id: uuid.UUID
    timestamp_offset_seconds: float
    eye_contact_detected: bool
    attention_score: float
    facial_expression: str
    head_pose_yaw: float | None
    head_pose_pitch: float | None
    body_metrics: dict | None = None
    created_at: datetime


class EngagementSummaryOut(BaseModel):
    """Aggregated engagement stats for the analytics page."""
    session_id: uuid.UUID
    sample_count: int
    avg_attention_score: float
    eye_contact_rate: float      # 0-1 fraction of samples with eye contact
    dominant_expression: str
    avg_head_pose_yaw: float | None
    avg_head_pose_pitch: float | None
