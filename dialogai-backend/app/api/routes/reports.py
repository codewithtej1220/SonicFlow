"""
/reports — generate and download session reports as PDF or CSV.

The report is generated on-demand (not cached) so it always reflects the
latest DB state. For high-traffic deploys, add a file-cache layer keyed by
(session_id, updated_at) and serve from object storage instead.
"""
import uuid
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.database import get_db
from app.models.feedback import FeedbackLog
from app.models.insight import SessionInsight
from app.models.report import Report
from app.models.scenario import Scenario
from app.models.scores import CommunicationScore
from app.models.session import CommunicationSession, SessionStatus
from app.models.user import User
from app.reporting.csv_generator import build_csv
from app.reporting.pdf_generator import build_pdf

router = APIRouter(prefix="/reports", tags=["reports"])


def _get_session_or_404(session_id: uuid.UUID, current_user: User, db: Session) -> CommunicationSession:
    session = db.get(CommunicationSession, session_id)
    if session is None or session.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Session not found")
    if session.user_id != current_user.id and current_user.role.value != "admin":
        raise HTTPException(status_code=403, detail="Not your session")
    if session.status != SessionStatus.COMPLETED:
        raise HTTPException(status_code=409, detail="Session must be completed before generating a report")
    return session


def _collect_report_data(session: CommunicationSession, db: Session, utc_offset: int = 0) -> dict:
    """Gather all data needed by both PDF and CSV generators."""
    score = db.query(CommunicationScore).filter(
        CommunicationScore.session_id == session.id
    ).first()

    report_row = db.query(Report).filter(Report.session_id == session.id).first()

    feedback = (
        db.query(FeedbackLog)
        .filter(FeedbackLog.session_id == session.id, FeedbackLog.deleted_at.is_(None))
        .order_by(FeedbackLog.timestamp_offset_seconds)
        .all()
    )

    scenario = db.get(Scenario, session.scenario_id)

    scores = {
        "overall": score.overall_score if score else 0,
        "clarity": score.clarity_score if score else 0,
        "confidence": score.confidence_score if score else 0,
        "engagement": score.engagement_score if score else 0,
        "filler_count": score.filler_word_count if score else 0,
        "wpm": score.words_per_minute if score else 0,
        "body_language": score.body_language_score if score else None,
        "content": score.content_score if score else None,
    }
    insight = db.query(SessionInsight).filter(SessionInsight.session_id == session.id).first()

    report_text = {
        "summary": report_row.summary if report_row else "Analysis not yet complete.",
        "strengths": report_row.strengths if report_row else "—",
        "weaknesses": report_row.weaknesses if report_row else "—",
        "recommendations": report_row.recommendations if report_row else "—",
    }

    feedback_dicts = [
        {
            "timestamp_offset_seconds": f.timestamp_offset_seconds,
            "category": f.category.value,
            "severity": f.severity.value,
            "message": f.message,
            "source_module": f.source_module,
        }
        for f in feedback
    ]

    return {
        "session_id": str(session.id),
        "scenario_name": scenario.display_name if scenario else "Unknown",
        "started_at": (session.started_at + timedelta(minutes=utc_offset)).isoformat() if session.started_at else "—",
        "duration_seconds": session.duration_seconds,
        "scores": scores,
        "report_text": report_text,
        "feedback_events": feedback_dicts,
        "insights": insight.data if insight else None,
    }


@router.get("/{session_id}/pdf")
def download_pdf(
    session_id: uuid.UUID,
    utc_offset: int = Query(0, ge=-720, le=840),   # minutes, so the date is the student's own
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    """Generate and stream a PDF report for the session."""
    session = _get_session_or_404(session_id, current_user, db)
    data = _collect_report_data(session, db, utc_offset)

    pdf_bytes = build_pdf(**data)

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="sonicflow-report-{str(session_id)[:8]}.pdf"',
            "Content-Length": str(len(pdf_bytes)),
        },
    )


@router.get("/{session_id}/csv")
def download_csv(
    session_id: uuid.UUID,
    utc_offset: int = Query(0, ge=-720, le=840),   # minutes, so the date is the student's own
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    """Generate and stream a CSV report for the session."""
    session = _get_session_or_404(session_id, current_user, db)
    data = _collect_report_data(session, db, utc_offset)

    csv_bytes = build_csv(**data)

    return Response(
        content=csv_bytes,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="sonicflow-report-{str(session_id)[:8]}.csv"',
            "Content-Length": str(len(csv_bytes)),
        },
    )
