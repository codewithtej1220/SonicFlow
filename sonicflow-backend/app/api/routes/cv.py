"""
/cv — computer vision engagement sample ingestion and retrieval.
Called from the browser MediaPipe pipeline during live sessions.

/admin/users/{id}/deactivate — soft-deactivate a user account.
"""
import uuid
from collections import Counter
from statistics import mean

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, require_admin
from app.database import get_db
from app.models.engagement import EngagementMetric
from app.models.feedback import FeedbackCategory, FeedbackLog, FeedbackSeverity
from app.models.session import CommunicationSession, SessionStatus
from app.models.user import User
from app.schemas.engagement import EngagementSampleIn, EngagementSampleOut, EngagementSummaryOut, LiveEventsIn

cv_router = APIRouter(prefix="/cv", tags=["computer-vision"])


@cv_router.post("/engagement/{session_id}", response_model=EngagementSampleOut, status_code=201)
def ingest_engagement_sample(
    session_id: uuid.UUID,
    payload: EngagementSampleIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EngagementMetric:
    """
    Called from the browser MediaPipe hook every ~2 seconds during a live
    session. Stores one engagement sample row.
    """
    session = db.get(CommunicationSession, session_id)
    if session is None or session.deleted_at is not None:
        raise HTTPException(404, "Session not found")
    if session.user_id != current_user.id:
        raise HTTPException(403, "Not your session")
    if session.status != SessionStatus.ACTIVE:
        raise HTTPException(409, "Session is not active")

    metric = EngagementMetric(
        session_id=session_id,
        timestamp_offset_seconds=payload.timestamp_offset_seconds,
        eye_contact_detected=payload.eye_contact_detected,
        attention_score=payload.attention_score,
        facial_expression=payload.facial_expression,
        head_pose_yaw=payload.head_pose_yaw,
        head_pose_pitch=payload.head_pose_pitch,
        body_metrics=payload.body_metrics.model_dump(exclude_none=True) if payload.body_metrics else None,
    )
    db.add(metric)
    db.commit()
    db.refresh(metric)
    return metric


@cv_router.post("/events/{session_id}", status_code=201)
def ingest_live_events(
    session_id: uuid.UUID,
    payload: LiveEventsIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """
    Persist caution/praise alerts the browser's live coach raised during the
    session, so they appear as markers on the recording afterwards. Accepted
    while ACTIVE and just after completion (the final flush races /end).
    """
    session = db.get(CommunicationSession, session_id)
    if session is None or session.deleted_at is not None:
        raise HTTPException(404, "Session not found")
    if session.user_id != current_user.id:
        raise HTTPException(403, "Not your session")
    if session.status not in (SessionStatus.ACTIVE, SessionStatus.COMPLETED):
        raise HTTPException(409, "Session is not active")

    for ev in payload.events:
        db.add(FeedbackLog(
            session_id=session_id,
            category=FeedbackCategory(ev.category),
            severity=FeedbackSeverity(ev.severity),
            message=ev.message,
            timestamp_offset_seconds=ev.timestamp_offset_seconds,
            source_module="live_coach",
        ))
    db.commit()
    return {"stored": len(payload.events)}


@cv_router.get("/engagement/{session_id}/summary", response_model=EngagementSummaryOut)
def get_engagement_summary(
    session_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EngagementSummaryOut:
    """Aggregated CV stats for a session's analytics page."""
    session = db.get(CommunicationSession, session_id)
    if session is None or session.deleted_at is not None:
        raise HTTPException(404, "Session not found")
    if session.user_id != current_user.id and current_user.role.value != "admin":
        raise HTTPException(403, "Not your session")

    samples = (
        db.query(EngagementMetric)
        .filter(EngagementMetric.session_id == session_id)
        .order_by(EngagementMetric.timestamp_offset_seconds)
        .all()
    )

    if not samples:
        return EngagementSummaryOut(
            session_id=session_id, sample_count=0, avg_attention_score=50.0,
            eye_contact_rate=0.0, dominant_expression="neutral",
            avg_head_pose_yaw=None, avg_head_pose_pitch=None,
        )

    expressions = Counter(s.facial_expression for s in samples)

    yaws = [s.head_pose_yaw for s in samples if s.head_pose_yaw is not None]
    pitches = [s.head_pose_pitch for s in samples if s.head_pose_pitch is not None]

    return EngagementSummaryOut(
        session_id=session_id,
        sample_count=len(samples),
        avg_attention_score=round(mean(s.attention_score for s in samples), 1),
        eye_contact_rate=round(sum(1 for s in samples if s.eye_contact_detected) / len(samples), 3),
        dominant_expression=expressions.most_common(1)[0][0],
        avg_head_pose_yaw=round(mean(yaws), 1) if yaws else None,
        avg_head_pose_pitch=round(mean(pitches), 1) if pitches else None,
    )


# ---------------------------------------------------------------------------
# Admin: user management (extends existing admin router)
# ---------------------------------------------------------------------------
admin_ext_router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_admin)])


@admin_ext_router.post("/users/{user_id}/deactivate", status_code=204)
def deactivate_user(
    user_id: uuid.UUID,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> None:
    """Soft-deactivate a user account (sets is_active=False, does not delete)."""
    user = db.get(User, user_id)
    if user is None or user.deleted_at is not None:
        raise HTTPException(404, "User not found")
    if user.id == current_user.id:
        raise HTTPException(400, "Cannot deactivate your own account")
    user.is_active = False
    db.commit()


@admin_ext_router.post("/users/{user_id}/activate", status_code=204)
def activate_user(
    user_id: uuid.UUID,
    db: Session = Depends(get_db),
) -> None:
    """Re-activate a previously deactivated user account."""
    user = db.get(User, user_id)
    if user is None or user.deleted_at is not None:
        raise HTTPException(404, "User not found")
    user.is_active = True
    db.commit()


@admin_ext_router.get("/health")
def system_health(db: Session = Depends(get_db)) -> dict:
    """Returns row counts for all main tables as a simple health signal."""
    from app.models.feedback import FeedbackLog
    from app.models.scores import CommunicationScore
    from app.models.session import CommunicationSession
    from app.models.user import User as UserModel

    return {
        "status": "ok",
        "counts": {
            "users": db.query(UserModel).filter(UserModel.deleted_at.is_(None)).count(),
            "sessions_total": db.query(CommunicationSession).filter(CommunicationSession.deleted_at.is_(None)).count(),
            "sessions_active": db.query(CommunicationSession).filter(
                CommunicationSession.status == SessionStatus.ACTIVE,
                CommunicationSession.deleted_at.is_(None)
            ).count(),
            "scores": db.query(CommunicationScore).count(),
            "feedback_events": db.query(FeedbackLog).filter(FeedbackLog.deleted_at.is_(None)).count(),
            "engagement_samples": db.query(EngagementMetric).count(),
        },
    }
