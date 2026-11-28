"""
/sessions — scenario-based practice session lifecycle.

create -> start -> end. `start`/`end` are separate from `create` because the
frontend creates the session record as soon as a scenario is picked (so a
session_id exists to attach WebSocket frames to), but only flips to ACTIVE
once the user actually begins recording.
"""
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.database import get_db
from app.models.scenario import Scenario
from app.models.session import CommunicationSession, SessionStatus
from app.models.user import User
from app.schemas.session import SessionCreate, SessionOut

router = APIRouter(prefix="/sessions", tags=["sessions"])


def _get_owned_session(session_id: uuid.UUID, current_user: User, db: Session) -> CommunicationSession:
    session = db.get(CommunicationSession, session_id)
    if session is None or session.deleted_at is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found")
    if session.user_id != current_user.id and current_user.role.value != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not your session")
    return session


@router.post("/create", response_model=SessionOut, status_code=status.HTTP_201_CREATED)
def create_session(
    payload: SessionCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CommunicationSession:
    scenario = db.query(Scenario).filter(Scenario.type == payload.scenario_type).first()
    if scenario is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unknown scenario type. Has the scenarios table been seeded?",
        )

    session = CommunicationSession(
        user_id=current_user.id,
        scenario_id=scenario.id,
        status=SessionStatus.CREATED,
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return session


@router.post("/{session_id}/start", response_model=SessionOut)
def start_session(
    session_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CommunicationSession:
    session = _get_owned_session(session_id, current_user, db)

    if session.status != SessionStatus.CREATED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot start a session in '{session.status.value}' state",
        )

    session.status = SessionStatus.ACTIVE
    session.started_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(session)
    return session


@router.post("/{session_id}/end", response_model=SessionOut)
def end_session(
    session_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CommunicationSession:
    import logging
    log = logging.getLogger(__name__)
    
    log.info("========================================")
    log.info("END SESSION REQUEST")
    log.info(f"Session ID: {session_id}")
    log.info(f"User ID: {current_user.id}")
    log.info("========================================")
    
    session = _get_owned_session(session_id, current_user, db)

    log.info(f"Current session status: {session.status}")
    if session.status != SessionStatus.ACTIVE:
        log.error(f"Cannot end session in '{session.status.value}' state")
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot end a session in '{session.status.value}' state",
        )

    now = datetime.now(timezone.utc)
    session.ended_at = now
    session.status = SessionStatus.COMPLETED
    if session.started_at is not None:
        # Handle both timezone-aware and naive datetimes
        started_at = session.started_at
        if started_at.tzinfo is None:
            # If started_at is naive, make it UTC-aware
            started_at = started_at.replace(tzinfo=timezone.utc)
        session.duration_seconds = int((now - started_at).total_seconds())
    
    log.info(f"Committing session end. New status: {session.status}")
    db.commit()
    db.refresh(session)
    log.info(f"Session {session_id} successfully ended. Status: {session.status}")
    log.info("========================================")

    # NOTE: scoring/report generation hooks in here once the NLP/CV/speech
    # modules exist — e.g. enqueue_scoring_job(session.id). Left as a clear
    # extension point rather than a stub function that does nothing yet.

    return session


@router.get("/{session_id}", response_model=SessionOut)
def get_session(
    session_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CommunicationSession:
    return _get_owned_session(session_id, current_user, db)


@router.get("", response_model=list[SessionOut])
def list_my_sessions(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[CommunicationSession]:
    return (
        db.query(CommunicationSession)
        .filter(CommunicationSession.user_id == current_user.id, CommunicationSession.deleted_at.is_(None))
        .order_by(CommunicationSession.created_at.desc())
        .all()
    )
