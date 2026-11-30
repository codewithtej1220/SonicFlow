"""
Coaching endpoints added for the Round 2 prototype.

  POST /setup/parse                    voice setup sentence -> practice settings (real)
  GET  /coach/corrected/{id}           what you meant: the session's transcript, corrected
  POST /coach/said-vs-meant/{id}       said vs meant, every change marked; saves the gap and topic
  GET  /coach/feedback/{id}?lang=en    one fix, try sentence, structure, bridges, unclear words, badges
  GET  /coach/progress?topic=          per-attempt fillers/min, pace, Hindi slips/min and gap

Feedback and progress read the analysed session's insight JSON, so they need no key.
"""
import uuid
from datetime import date
from dataclasses import asdict

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.routes.sessions import _get_owned_session
from app.config import settings
from app.core.deps import get_current_user
from app.database import get_db
from app.intelligence.nlp.coach_card import badges, one_fix, structure
from app.intelligence.nlp.corrector import correct
from app.intelligence.nlp.setup_parser import parse_setup
from app.intelligence.speech.said_vs_meant import compare
from app.models.insight import SessionInsight
from app.models.session import CommunicationSession
from app.models.transcript import Transcript
from app.models.user import User

setup_router = APIRouter(prefix="/setup", tags=["coach"])
coach_router = APIRouter(prefix="/coach", tags=["coach"])


class SetupIn(BaseModel):
    text: str = Field(min_length=1, max_length=500)
    # The student's own date. The server runs in UTC, which is a day behind in India until 5:30 am.
    today: date | None = None


class SaidVsMeantIn(BaseModel):
    # Filled in from the transcript, so it must fit the longest talk.
    clean_text: str = Field(max_length=100000)
    # Optional: compare against this instead of the session's stored transcript.
    raw_text: str | None = Field(default=None, max_length=20000)
    # The practice topic (from /setup/parse), so progress can be grouped by it.
    topic: str | None = Field(default=None, max_length=200)


def _key_status() -> dict:
    """Tells the UI which optional features are on, so it can show "key not set"."""
    return {"llm": bool(settings.OPENAI_API_KEY), "message": None if settings.OPENAI_API_KEY else "OPENAI_API_KEY not set: using basic mode"}


@setup_router.post("/parse")
def parse_setup_sentence(payload: SetupIn) -> dict:
    return asdict(parse_setup(payload.text, payload.today))


def _transcript(session_id: uuid.UUID, db: Session) -> str:
    rows = db.query(Transcript).filter(Transcript.session_id == session_id).order_by(Transcript.sequence).all()
    return " ".join(r.text for r in rows)


@coach_router.get("/corrected/{session_id}")
def corrected(
    session_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    session = _get_owned_session(session_id, current_user, db)
    text, source = correct(_transcript(session.id, db))
    return {"text": text, "source": source, "keys": _key_status()}


@coach_router.post("/said-vs-meant/{session_id}")
def said_vs_meant(
    session_id: uuid.UUID,
    payload: SaidVsMeantIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    session = _get_owned_session(session_id, current_user, db)
    raw = payload.raw_text if payload.raw_text is not None else _transcript(session.id, db)
    insight = _insight(session.id, db)
    unclear = []
    if insight is not None and payload.raw_text is None:   # positions only fit the stored transcript
        unclear = ((insight.data or {}).get("speech") or {}).get("unclear_words") or []
    result = asdict(compare(raw, payload.clean_text, {u["position"] for u in unclear}))
    if insight is not None:   # not analysed yet: nothing to attach the gap to
        coach = {**(insight.data or {}).get("coach", {}), "gap_percent": result["gap_percent"]}
        if payload.topic:
            coach["topic"] = payload.topic.strip()
        insight.data = {**(insight.data or {}), "coach": coach}   # reassign so SQLAlchemy saves the JSON
        db.commit()
    result["saved"] = insight is not None
    return result


def _insight(session_id: uuid.UUID, db: Session) -> SessionInsight | None:
    return db.query(SessionInsight).filter(SessionInsight.session_id == session_id).first()


def _analysed_sessions(user: User, db: Session) -> list[tuple[CommunicationSession, dict]]:
    """The user's analysed sessions, oldest first, with their insight data."""
    rows = (
        db.query(CommunicationSession, SessionInsight)
        .join(SessionInsight, SessionInsight.session_id == CommunicationSession.id)
        .filter(CommunicationSession.user_id == user.id, CommunicationSession.deleted_at.is_(None))
        .order_by(CommunicationSession.created_at)
        .all()
    )
    return [(s, i.data or {}) for s, i in rows]


@coach_router.get("/feedback/{session_id}")
def feedback(
    session_id: uuid.UUID,
    lang: str = "en",
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    session = _get_owned_session(session_id, current_user, db)
    insight = _insight(session.id, db)
    if insight is None:
        return {"analysed": False, "keys": _key_status(), "issue": None, "fix_text": None,
                "try_sentence": None, "language": lang, "structure": None, "bridges": [],
                "unclear_spans": [], "badges": []}
    data = insight.data or {}
    # Comeback compares with the user's previous attempt at the same scenario.
    same = [(s, d) for s, d in _analysed_sessions(session.user, db) if s.scenario_id == session.scenario_id]
    k = [s.id for s, _ in same].index(session.id)
    previous = same[k - 1][1] if k > 0 else None
    speech = data.get("speech", {})
    return {
        "analysed": True,
        "keys": _key_status(),
        **one_fix(data, lang),
        "structure": structure(data),
        "bridges": speech.get("bridges", []),
        "unclear_spans": speech.get("unclear_words", []),
        "badges": badges(data, previous),
    }


@coach_router.get("/progress")
def progress(
    topic: str | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    want = topic.strip().lower() if topic else None
    previous_by_scenario: dict[uuid.UUID, dict] = {}
    attempts = []
    for session, data in _analysed_sessions(current_user, db):
        previous = previous_by_scenario.get(session.scenario_id)
        previous_by_scenario[session.scenario_id] = data
        coach = data.get("coach") or {}
        if want and coach.get("topic", "").lower() != want:
            continue
        speech = data.get("speech") or {}
        finished_at = session.ended_at or session.created_at
        attempts.append({
            "n": len(attempts) + 1,
            "session_id": str(session.id),
            "date": session.created_at.isoformat() if session.created_at else None,
            "finished_at": finished_at.isoformat() if finished_at else None,
            "fillers_per_min": speech.get("fillers_per_minute"),
            "wpm": speech.get("words_per_minute"),
            # None for recordings made before slips were counted; 0 would look like a perfect run.
            "slips_per_min": speech.get("slips_per_minute"),
            "gap_percent": coach.get("gap_percent"),
            "badges": badges(data, previous),
        })
    return {"topic": topic, "attempts": attempts}
