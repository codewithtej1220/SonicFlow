"""
/analytics — read-only endpoints returning scoring and feedback for completed
sessions. These power the analytics dashboard in the frontend.
"""
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.database import get_db
from app.models.feedback import FeedbackLog
from app.models.insight import SessionInsight
from app.models.report import Report
from app.models.scenario import Scenario
from app.models.scores import CommunicationScore
from app.models.session import CommunicationSession
from app.models.transcript import Transcript
from app.models.user import User
from app.schemas.analytics import SessionAnalyticsOut, SessionDetailsOut

router = APIRouter(prefix="/analytics", tags=["analytics"])


def _assert_session_access(
    session_id: uuid.UUID, current_user: User, db: Session
) -> CommunicationSession:
    session = db.get(CommunicationSession, session_id)
    if session is None or session.deleted_at is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found")
    if session.user_id != current_user.id and current_user.role.value != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not your session")
    return session


def _build_analytics(session: CommunicationSession, db: Session, scenarios: dict | None = None) -> SessionAnalyticsOut:
    score = (
        db.query(CommunicationScore)
        .filter(CommunicationScore.session_id == session.id)
        .first()
    )
    feedback = (
        db.query(FeedbackLog)
        .filter(FeedbackLog.session_id == session.id, FeedbackLog.deleted_at.is_(None))
        .order_by(FeedbackLog.timestamp_offset_seconds)
        .all()
    )
    transcript_count = (
        db.query(Transcript)
        .filter(Transcript.session_id == session.id, Transcript.deleted_at.is_(None))
        .count()
    )
    scenario = (scenarios or {}).get(session.scenario_id) or db.get(Scenario, session.scenario_id)

    return SessionAnalyticsOut(
        session_id=session.id,
        score=score,
        feedback=feedback,
        transcript_count=transcript_count,
        duration_seconds=session.duration_seconds,
        has_video=session.video_path is not None,
        analysis_status=session.analysis_status,
        analysis_error=session.analysis_error,
        scenario_type=getattr(scenario.type, "value", scenario.type) if scenario else None,
        scenario_name=scenario.display_name if scenario else None,
        started_at=session.started_at,
    )


@router.get("/session/{session_id}", response_model=SessionAnalyticsOut)
def get_session_analytics(
    session_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SessionAnalyticsOut:
    session = _assert_session_access(session_id, current_user, db)
    return _build_analytics(session, db)


@router.get("/session/{session_id}/details", response_model=SessionDetailsOut)
def get_session_details(
    session_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SessionDetailsOut:
    """Insights payload (transcript, filler timeline, rubric, rewrites, body language) + report text."""
    session = _assert_session_access(session_id, current_user, db)
    insight = db.query(SessionInsight).filter(SessionInsight.session_id == session.id).first()
    report = db.query(Report).filter(Report.session_id == session.id).first()
    return SessionDetailsOut(
        session_id=session.id,
        report=report,
        insights=insight.data if insight else None,
    )


@router.get("/history", response_model=list[SessionAnalyticsOut])
def get_analytics_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[SessionAnalyticsOut]:
    """All completed sessions for the current user with their scores."""
    sessions = (
        db.query(CommunicationSession)
        .filter(
            CommunicationSession.user_id == current_user.id,
            CommunicationSession.deleted_at.is_(None),
        )
        .order_by(CommunicationSession.created_at.desc())
        .limit(50)
        .all()
    )

    scenarios = {sc.id: sc for sc in db.query(Scenario).all()}
    return [_build_analytics(session, db, scenarios) for session in sessions]
