"""
Coaching endpoints added for the Round 2 prototype.

  POST /setup/parse                    voice setup sentence -> practice settings (real)
  POST /coach/said-vs-meant/{id}       Whisper raw vs Wispr Flow clean (real)
  GET  /coach/feedback/{id}            bridges and unclear words (real, once analysed);
                                       one fix, structure, badges (stub for now)
  GET  /coach/progress                 per-attempt numbers for a topic (stub for now)

Stubs return realistic sample data marked "stub": true so the frontend can be
built against the final shape before the logic lands.
"""
import uuid
from dataclasses import asdict

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.routes.sessions import _get_owned_session
from app.config import settings
from app.core.deps import get_current_user
from app.database import get_db
from app.intelligence.nlp.setup_parser import parse_setup
from app.intelligence.speech.said_vs_meant import compare
from app.models.insight import SessionInsight
from app.models.transcript import Transcript
from app.models.user import User

setup_router = APIRouter(prefix="/setup", tags=["coach"])
coach_router = APIRouter(prefix="/coach", tags=["coach"])


class SetupIn(BaseModel):
    text: str = Field(min_length=1, max_length=500)


class SaidVsMeantIn(BaseModel):
    clean_text: str = Field(max_length=20000)
    # Optional: compare against this instead of the session's stored transcript
    # (used by the fallback where key sentences are re-dictated after the run).
    raw_text: str | None = Field(default=None, max_length=20000)


def _key_status() -> dict:
    """Tells the UI which optional features are on, so it can show "key not set"."""
    return {"llm": bool(settings.OPENAI_API_KEY), "message": None if settings.OPENAI_API_KEY else "OPENAI_API_KEY not set: using basic mode"}


@setup_router.post("/parse")
def parse_setup_sentence(payload: SetupIn) -> dict:
    return asdict(parse_setup(payload.text))


@coach_router.post("/said-vs-meant/{session_id}")
def said_vs_meant(
    session_id: uuid.UUID,
    payload: SaidVsMeantIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    session = _get_owned_session(session_id, current_user, db)
    raw = payload.raw_text
    if raw is None:
        rows = db.query(Transcript).filter(Transcript.session_id == session.id).order_by(Transcript.sequence).all()
        raw = " ".join(r.text for r in rows)
    return asdict(compare(raw, payload.clean_text))


@coach_router.get("/feedback/{session_id}")
def feedback(
    session_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    session = _get_owned_session(session_id, current_user, db)
    insight = db.query(SessionInsight).filter(SessionInsight.session_id == session.id).first()
    speech = (insight.data or {}).get("speech", {}) if insight else {}
    return {
        "stub": True,   # fix_text, try_sentence, structure and badges are still sample data
        "analysed": insight is not None,
        "keys": _key_status(),
        "fix_text": "Great start! Cut down on 'basically' and say your three points at the start.",
        "try_sentence": "Today I'll cover three points: cost, efficiency and storage.",
        "language": "en",
        "structure": {"points_up_front": False, "summary": True},
        "bridges": speech.get("bridges", []),
        "unclear_spans": speech.get("unclear_words", []),
        "badges": ["filler_fighter"],
    }


@coach_router.get("/progress")
def progress(topic: str, current_user: User = Depends(get_current_user)) -> dict:
    return {
        "stub": True,
        "topic": topic,
        "attempts": [
            {"n": 1, "fillers_per_min": 9.0, "wpm": 172, "gap_percent": 31.0},
            {"n": 2, "fillers_per_min": 5.2, "wpm": 150, "gap_percent": 22.0},
            {"n": 3, "fillers_per_min": 2.8, "wpm": 141, "gap_percent": 14.0},
        ],
    }
