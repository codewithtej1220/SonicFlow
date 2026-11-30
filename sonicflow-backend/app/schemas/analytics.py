import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.models.feedback import FeedbackCategory, FeedbackSeverity
from app.models.scores import CommunicationScore


class ScoreOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    session_id: uuid.UUID
    clarity_score: float
    confidence_score: float
    engagement_score: float
    overall_score: float
    filler_word_count: int
    words_per_minute: float
    body_language_score: float | None = None
    content_score: float | None = None
    pace_score: float | None = None
    created_at: datetime


class FeedbackOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    session_id: uuid.UUID
    category: FeedbackCategory
    severity: FeedbackSeverity
    message: str
    timestamp_offset_seconds: float
    source_module: str


class SessionAnalyticsOut(BaseModel):
    """Full analytics payload for one session."""
    session_id: uuid.UUID
    score: ScoreOut | None
    feedback: list[FeedbackOut]
    transcript_count: int
    duration_seconds: int | None
    has_video: bool
    analysis_status: str | None = None
    analysis_error: str | None = None
    scenario_type: str | None = None
    scenario_name: str | None = None
    started_at: datetime | None = None


class ReportTextOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    summary: str | None
    strengths: str | None
    weaknesses: str | None
    recommendations: str | None


class SessionDetailsOut(BaseModel):
    """Detailed analysis behind the analytics page (insights + report text)."""
    session_id: uuid.UUID
    report: ReportTextOut | None
    insights: dict | None
