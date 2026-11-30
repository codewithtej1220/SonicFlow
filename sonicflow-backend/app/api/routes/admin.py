"""
/admin — admin-only visibility into users and sessions.

Every route here is gated by require_admin, which checks the JWT-derived
role. This is the thin slice for now; system-health and account-management
mutations (deactivate user, etc.) are natural next additions on this router.
"""
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.deps import require_admin
from app.database import get_db
from app.models.session import CommunicationSession
from app.models.user import User
from app.schemas.auth import UserOut
from app.schemas.session import SessionOut

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_admin)])


@router.get("/users", response_model=list[UserOut])
def list_users(db: Session = Depends(get_db)) -> list[User]:
    return db.query(User).filter(User.deleted_at.is_(None)).order_by(User.created_at.desc()).all()


@router.get("/sessions", response_model=list[SessionOut])
def list_all_sessions(db: Session = Depends(get_db)) -> list[CommunicationSession]:
    return (
        db.query(CommunicationSession)
        .filter(CommunicationSession.deleted_at.is_(None))
        .order_by(CommunicationSession.created_at.desc())
        .all()
    )
