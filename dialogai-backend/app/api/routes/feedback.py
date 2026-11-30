"""
/feedback/upload — accepts an audio file for a completed session, runs the
full intelligence pipeline (transcription → speech analysis → NLP → scoring),
and persists the results.

The endpoint returns immediately (202 Accepted) while analysis runs in a
FastAPI BackgroundTask. For long recordings in production, replace
BackgroundTasks with Celery/ARQ to avoid blocking a worker thread.

/feedback/live — WebSocket endpoint for real-time feedback streaming.
"""
import logging
import uuid
from pathlib import Path

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    Form,
    HTTPException,
    UploadFile,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.database import get_db, SessionLocal
from app.intelligence.pipeline import run_session_analysis
from app.intelligence.speech.transcriber import save_upload_to_temp, transcribe_audio_file
from app.models.scenario import Scenario
from app.models.session import CommunicationSession, SessionStatus
from app.models.user import User

log = logging.getLogger(__name__)

router = APIRouter(prefix="/feedback", tags=["feedback"])

ALLOWED_AUDIO_TYPES = {
    "audio/wav", "audio/wave", "audio/webm", "audio/ogg",
    "audio/mp4", "audio/mpeg", "audio/mp3", "audio/x-wav",
}
MAX_UPLOAD_BYTES = 100 * 1024 * 1024   # 100 MB


@router.post("/upload/{session_id}", status_code=status.HTTP_202_ACCEPTED)
async def upload_audio(
    session_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    audio: UploadFile = File(...),
    video: UploadFile | None = File(None),
    wispr_text: str = Form("", max_length=100000),   # what Wispr Flow typed during the run, if it was used
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """
    Upload audio for a completed session. Triggers transcription + full
    analysis as a background task.

    Returns immediately with 202 — the analytics endpoint will return data
    once analysis is done (typically 10-60 s depending on audio length and
    hardware).
    """
    log.info("========================================")
    log.info("AUDIO UPLOAD REQUEST RECEIVED")
    log.info(f"Session ID: {session_id}")
    log.info(f"User ID: {current_user.id}")
    log.info(f"Audio filename: {audio.filename}")
    log.info(f"Audio content-type: {audio.content_type}")
    log.info(f"Video included: {video is not None}")
    if video:
        log.info(f"Video filename: {video.filename}")
        log.info(f"Video content-type: {video.content_type}")
    log.info("========================================")
    
    session = db.get(CommunicationSession, session_id)
    if session is None or session.deleted_at is not None:
        log.error(f"Session {session_id} not found or deleted")
        raise HTTPException(status_code=404, detail="Session not found")
    if session.user_id != current_user.id:
        log.error(f"User {current_user.id} does not own session {session_id} (owner: {session.user_id})")
        raise HTTPException(status_code=403, detail="Not your session")
    
    log.info(f"Session status: {session.status}")
    if session.status != SessionStatus.COMPLETED:
        log.error(f"Session {session_id} is in '{session.status}' state, not COMPLETED")
        raise HTTPException(
            status_code=409,
            detail="Session must be in 'completed' state before uploading audio.",
        )

    if audio.content_type not in ALLOWED_AUDIO_TYPES:
        # Check if base type (without codec) is allowed
        base_content_type = audio.content_type.split(';')[0].strip() if audio.content_type else ""
        if base_content_type not in ALLOWED_AUDIO_TYPES:
            raise HTTPException(
                status_code=415,
                detail=f"Unsupported file type: {audio.content_type}. "
                       f"Accepted: {', '.join(ALLOWED_AUDIO_TYPES)}",
            )

    content = await audio.read()
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Audio file exceeds 100 MB limit.")

    # Determine suffix from content-type for ffmpeg
    # Strip codec parameters (e.g., "audio/webm;codecs=opus" -> "audio/webm")
    base_content_type = (audio.content_type or "").split(';')[0].strip()
    suffix_map = {
        "audio/wav": ".wav", "audio/wave": ".wav", "audio/x-wav": ".wav",
        "audio/webm": ".webm", "audio/ogg": ".ogg", "audio/mp4": ".mp4",
        "audio/mpeg": ".mp3", "audio/mp3": ".mp3",
    }
    suffix = suffix_map.get(base_content_type, ".wav")
    tmp_path = save_upload_to_temp(content, suffix=suffix)

    # Retrieve scenario for GPT context and scenario-specific scoring
    scenario = db.get(Scenario, session.scenario_id)
    scenario_name = scenario.display_name if scenario else "general practice"
    scenario_type = getattr(scenario.type, "value", scenario.type) if scenario else None

    # Save video if provided
    video_path = None
    if video:
        try:
            video_content = await video.read()
            if len(video_content) > 0:
                # Save video to permanent storage (videos/<session_id>.webm)
                from pathlib import Path
                video_dir = Path("videos")
                video_dir.mkdir(exist_ok=True)
                video_path = video_dir / f"{session_id}.webm"
                video_path.write_bytes(video_content)
                log.info(f"Video saved to {video_path}")
                
                # Update session with video path
                session.video_path = str(video_path)
                db.commit()
        except Exception as e:
            log.error(f"Failed to save video: {e}")

    session.analysis_status = "pending"
    session.analysis_error = None
    db.commit()

    background_tasks.add_task(
        _run_analysis_background,
        session_id=session_id,
        audio_path=tmp_path,
        scenario_name=scenario_name,
        scenario_type=scenario_type,
        wispr_text=wispr_text,
    )

    return {
        "status": "accepted",
        "message": "Audio received. Analysis running in background.",
        "session_id": str(session_id),
        "poll_url": f"/analytics/session/{session_id}",
    }


def _run_analysis_background(
    session_id: uuid.UUID,
    audio_path: Path,
    scenario_name: str,
    scenario_type: str | None = None,
    wispr_text: str = "",
) -> None:
    """Background worker: transcribe, analyse, persist, clean up temp file."""
    db = SessionLocal()
    session = db.get(CommunicationSession, session_id)
    try:
        if session is not None:
            session.analysis_status = "processing"
            db.commit()
        segments, source = transcribe_audio_file(audio_path, wispr_text)
        run_session_analysis(
            session_id=session_id,
            segments=segments,
            db=db,
            scenario_name=scenario_name,
            scenario_type=scenario_type,
            audio_path=audio_path,
            transcript_source=source,
        )
    except Exception as e:  # noqa: BLE001
        log.exception("Background analysis failed for session %s", session_id)
        db.rollback()
        if session is not None:
            session.analysis_status = "failed"
            session.analysis_error = f"Transcription failed: {e}"
            db.commit()
    finally:
        db.close()
        try:
            audio_path.unlink(missing_ok=True)
        except Exception:  # noqa: BLE001
            pass


# ---------------------------------------------------------------------------
# WebSocket — live feedback stream
# ---------------------------------------------------------------------------

class LiveFeedbackManager:
    """
    Tracks active WebSocket connections per session so the background
    analysis pipeline can push events to the browser as they arrive.

    Currently in-process (single-instance). Replace connections dict with
    a Redis pub/sub channel keyed by session_id for multi-instance deploys.
    """

    def __init__(self):
        self._connections: dict[str, list[WebSocket]] = {}

    async def connect(self, session_id: str, ws: WebSocket) -> None:
        await ws.accept()
        self._connections.setdefault(session_id, []).append(ws)

    def disconnect(self, session_id: str, ws: WebSocket) -> None:
        conns = self._connections.get(session_id, [])
        if ws in conns:
            conns.remove(ws)

    async def broadcast(self, session_id: str, message: dict) -> None:
        for ws in list(self._connections.get(session_id, [])):
            try:
                await ws.send_json(message)
            except Exception:  # noqa: BLE001
                self.disconnect(session_id, ws)


feedback_manager = LiveFeedbackManager()


@router.get("/video/{session_id}")
async def get_session_video(
    session_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FileResponse:
    """Serve the recorded video for a session."""
    session = db.get(CommunicationSession, session_id)
    if session is None or session.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Session not found")
    if session.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not your session")
    
    if not session.video_path:
        raise HTTPException(status_code=404, detail="No video available for this session")
    
    from pathlib import Path
    video_path = Path(session.video_path)
    if not video_path.exists():
        raise HTTPException(status_code=404, detail="Video file not found")
    
    return FileResponse(
        path=str(video_path),
        media_type="video/webm",
        filename=f"session-{str(session_id)[:8]}.webm"
    )


@router.websocket("/live/{session_id}")
async def live_feedback_ws(
    session_id: str,
    websocket: WebSocket,
) -> None:
    """
    WebSocket endpoint. The frontend connects here after starting a session.
    The analysis pipeline (or future real-time audio streaming module) calls
    feedback_manager.broadcast() to push events to all connected clients.

    Authentication: pass JWT as query param `?token=<access_token>` since
    WebSocket upgrade requests can't carry Authorization headers.
    Token verification is a TODO for Phase 4 (currently open for simplicity).
    """
    await feedback_manager.connect(session_id, websocket)
    try:
        # Keep the connection open until the client disconnects
        while True:
            await websocket.receive_text()   # heartbeat / ack from client
    except WebSocketDisconnect:
        feedback_manager.disconnect(session_id, websocket)
