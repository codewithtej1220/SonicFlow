"""
Import every model here so that:
1. SQLAlchemy can resolve string-based relationship() references across files.
2. Alembic's autogenerate sees the complete metadata when this package is imported.
"""
from app.models.engagement import EngagementMetric  # noqa: F401
from app.models.insight import SessionInsight  # noqa: F401
from app.models.feedback import FeedbackCategory, FeedbackLog, FeedbackSeverity  # noqa: F401
from app.models.report import Report, ReportFormat  # noqa: F401
from app.models.scenario import Scenario, ScenarioType  # noqa: F401
from app.models.scores import CommunicationScore  # noqa: F401
from app.models.session import CommunicationSession, SessionStatus  # noqa: F401
from app.models.transcript import SpeakerType, Transcript  # noqa: F401
from app.models.user import User, UserRole  # noqa: F401

__all__ = [
    "User",
    "UserRole",
    "Scenario",
    "ScenarioType",
    "CommunicationSession",
    "SessionStatus",
    "Transcript",
    "SpeakerType",
    "FeedbackLog",
    "FeedbackCategory",
    "FeedbackSeverity",
    "CommunicationScore",
    "EngagementMetric",
    "Report",
    "ReportFormat",
    "SessionInsight",
]
