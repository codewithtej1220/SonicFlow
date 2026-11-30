"""
Session analysis orchestrator.

Called after a session ends. Runs the full pipeline:
  1. Speech analysis (fillers, hedges, pace timeline, pauses) — synchronous
  2. Prosody (pitch variety, volume, trailing off) from the raw audio
  3. Body language from the CV samples the browser posted during the session
  4. NLP enrichment (scenario rubric, rewrites, drills; GPT when configured)
  5. Score computation — scenario-weighted, deterministic from steps 1-4
  6. DB persistence — Transcript rows, FeedbackLog, CommunicationScore,
     Report, and the SessionInsight JSON payload the analytics page renders

Designed to run as a background task (FastAPI BackgroundTasks) so the
upload endpoint returns immediately while analysis runs. Progress is
tracked on `sessions.analysis_status` (pending -> processing -> done|failed).
"""
import asyncio
import logging
import uuid
from dataclasses import asdict
from pathlib import Path

from sqlalchemy.orm import Session

from app.config import settings
from app.intelligence.nlp.gpt_analyser import run_nlp_pipeline
from app.intelligence.scenarios import ScenarioProfile, get_profile
from app.intelligence.scoring import compute_scores, score_summary_text
from app.intelligence.speech.analyser import (
    _build_word_timestamp_map,
    analyse_speech,
    find_filler_bursts,
    generate_speech_feedback,
)
from app.intelligence.speech.bridges import find_bridges, hindi_word_positions, translate_bridges
from app.intelligence.speech.fillers import detect_disfluencies
from app.intelligence.types import (
    BodyLanguageAnalysis,
    FillerOccurrence,
    NLPAnalysis,
    SessionScores,
    SpeechAnalysis,
    TranscriptSegment,
)
from app.intelligence.vision.body_language import analyse_body_language
from app.models.engagement import EngagementMetric
from app.models.feedback import FeedbackCategory, FeedbackLog, FeedbackSeverity
from app.models.insight import SessionInsight
from app.models.report import Report, ReportFormat
from app.models.scores import CommunicationScore
from app.models.session import CommunicationSession
from app.models.transcript import SpeakerType, Transcript

log = logging.getLogger(__name__)

LIVE_SOURCE = "live_coach"
MIN_WORDS_FOR_ANALYSIS = 5

_SEV_MAP = {
    "warning": FeedbackSeverity.WARNING,
    "positive": FeedbackSeverity.POSITIVE,
    "info": FeedbackSeverity.INFO,
}
_CAT_MAP = {c.value: c for c in FeedbackCategory}


def run_session_analysis(
    session_id: uuid.UUID,
    segments: list[TranscriptSegment],
    db: Session,
    scenario_name: str = "general practice",
    engagement_score: float = 50.0,
    scenario_type: str | None = None,
    audio_path: Path | None = None,
    transcript_source: str | None = None,
) -> None:
    """
    Synchronous entry point for BackgroundTasks.

    In a production setup with many concurrent sessions you'd offload this to
    Celery or ARQ. For now, BackgroundTasks is the right level of complexity.
    """
    asyncio.run(
        _analyse_async(session_id, segments, db, scenario_name, engagement_score, scenario_type, audio_path, transcript_source)
    )


def _load_samples(session_id: uuid.UUID, db: Session) -> list[dict]:
    rows = (
        db.query(EngagementMetric)
        .filter(EngagementMetric.session_id == session_id)
        .order_by(EngagementMetric.timestamp_offset_seconds)
        .all()
    )
    return [
        {
            "t": r.timestamp_offset_seconds,
            "eye_contact": r.eye_contact_detected,
            "attention": r.attention_score,
            "expression": r.facial_expression,
            "yaw": r.head_pose_yaw,
            "pitch": r.head_pose_pitch,
            "body": r.body_metrics or {},
        }
        for r in rows
    ]


async def _analyse_async(
    session_id: uuid.UUID,
    segments: list[TranscriptSegment],
    db: Session,
    scenario_name: str,
    engagement_score: float,
    scenario_type: str | None,
    audio_path: Path | None,
    transcript_source: str | None = None,
) -> None:
    log.info("Starting analysis for session %s", session_id)
    session = db.get(CommunicationSession, session_id)
    profile = get_profile(scenario_type)

    try:
        # --- 1. Speech analysis ---
        speech = analyse_speech(segments, profile.wpm_range)
        log.info(
            "Speech: %.0f wpm (%s), %d fillers, %d hedges, %d pauses",
            speech.words_per_minute, speech.pace_label, speech.filler_count,
            len(speech.hedge_occurrences), len(speech.pauses),
        )
        if speech.total_words < MIN_WORDS_FOR_ANALYSIS:
            _mark(session, db, "failed",
                  "No speech was detected in the recording. Check that the right microphone "
                  "is selected and unmuted, then try again.")
            return

        word_times = _build_word_timestamp_map(speech.full_text.split(), segments)
        speech.bridges = await translate_bridges(find_bridges(speech.full_text, word_times))

        # --- 2. Prosody ---
        if audio_path is not None and settings.ENABLE_PROSODY:
            from app.intelligence.speech.prosody import analyse_prosody
            speech.prosody = await asyncio.to_thread(analyse_prosody, audio_path, segments)
            if speech.prosody:
                log.info("Prosody: pitch var %.1f st, expressiveness %.0f",
                         speech.prosody.pitch_variability_st, speech.prosody.expressiveness_score)

        # --- 3. Body language ---
        samples = _load_samples(session_id, db)
        body = analyse_body_language(samples)
        if body:
            log.info("Body: eye contact %.0f%%, body score %.0f", body.eye_contact_rate * 100, body.body_language_score)

        # --- 4. NLP enrichment ---
        nlp = await run_nlp_pipeline(
            full_text=speech.full_text,
            filler_count=speech.filler_count,
            scenario=scenario_name,
            profile=profile,
            speech=speech,
            body=body,
            word_times=word_times,
        )
        log.info("NLP (%s): clarity=%.1f content=%s, %d rewrites",
                 nlp.source, nlp.clarity_score, nlp.content_score, len(nlp.rewrites))

        # --- 5. Scores ---
        scores = compute_scores(
            speech, nlp, engagement_score, body=body, profile=profile, has_engagement=body is not None,
        )
        if not nlp.coach_summary:
            from app.intelligence.nlp.coach import coach_summary
            nlp.coach_summary = coach_summary(scores.overall_score, speech, body, nlp.rubric, profile)
        log.info("Scores: overall=%.1f clarity=%.1f confidence=%.1f",
                 scores.overall_score, scores.clarity_score, scores.confidence_score)

        # --- 6. Persist ---
        _persist(session_id, segments, speech, nlp, scores, body, samples, profile, db, transcript_source)
        _mark(session, db, "done")
        log.info("Analysis persisted for session %s", session_id)
    except Exception as e:   # noqa: BLE001
        log.exception("Analysis failed for session %s", session_id)
        db.rollback()
        _mark(session, db, "failed", f"Analysis error: {e}")


def _mark(session: CommunicationSession | None, db: Session, status: str, error: str | None = None) -> None:
    if session is None:
        return
    session.analysis_status = status
    session.analysis_error = error
    db.commit()


def _clear_previous(session_id: uuid.UUID, db: Session) -> None:
    """Make re-analysis idempotent. Live-coach events from the session itself are kept."""
    db.query(Transcript).filter(Transcript.session_id == session_id).delete()
    db.query(FeedbackLog).filter(
        FeedbackLog.session_id == session_id, FeedbackLog.source_module != LIVE_SOURCE
    ).delete()
    db.query(CommunicationScore).filter(CommunicationScore.session_id == session_id).delete()
    db.query(Report).filter(Report.session_id == session_id).delete()
    db.query(SessionInsight).filter(SessionInsight.session_id == session_id).delete()
    db.flush()


def _feedback_row(session_id: uuid.UUID, event: dict, source: str) -> FeedbackLog:
    return FeedbackLog(
        session_id=session_id,
        category=_CAT_MAP.get(event["category"], FeedbackCategory.GENERAL),
        severity=_SEV_MAP.get(event["severity"], FeedbackSeverity.INFO),
        message=event["message"],
        timestamp_offset_seconds=float(event.get("timestamp_offset") or 0.0),
        source_module=source,
    )


def _persist(
    session_id: uuid.UUID,
    segments: list[TranscriptSegment],
    speech: SpeechAnalysis,
    nlp: NLPAnalysis,
    scores: SessionScores,
    body: BodyLanguageAnalysis | None,
    samples: list[dict],
    profile: ScenarioProfile,
    db: Session,
    transcript_source: str | None = None,
) -> None:
    old = db.query(SessionInsight).filter(SessionInsight.session_id == session_id).first()
    coach = (old.data or {}).get("coach") if old else None   # said-vs-meant gap and topic survive re-analysis
    _clear_previous(session_id, db)

    # Transcript rows (one per segment)
    for i, seg in enumerate(segments):
        db.add(Transcript(
            session_id=session_id,
            speaker=SpeakerType.USER,
            sequence=i,
            text=seg.text,
            start_offset_seconds=seg.start,
            end_offset_seconds=seg.end,
            confidence=seg.confidence,
        ))

    # FeedbackLog rows: speech/voice, body language, knowledge gaps
    for event in generate_speech_feedback(speech):
        db.add(_feedback_row(session_id, event, "speech_analyser"))
    if body:
        for event in body.feedback:
            db.add(_feedback_row(session_id, event, "body_language"))
    for note in nlp.knowledge_gap_notes:
        db.add(_feedback_row(session_id, {
            "category": "knowledge_gap", "severity": "warning", "message": note, "timestamp_offset": 0.0,
        }, "nlp_gpt" if nlp.source == "gpt" else "nlp_heuristic"))

    db.add(CommunicationScore(
        session_id=session_id,
        clarity_score=scores.clarity_score,
        confidence_score=scores.confidence_score,
        engagement_score=scores.engagement_score,
        overall_score=scores.overall_score,
        filler_word_count=scores.filler_word_count,
        words_per_minute=scores.words_per_minute,
        body_language_score=scores.body_language_score,
        content_score=scores.content_score,
        pace_score=scores.pace_score,
    ))

    text_parts = score_summary_text(scores, nlp, speech, body)
    db.add(Report(
        session_id=session_id,
        format=ReportFormat.PDF,   # PDF/CSV files are generated on demand from these fields
        file_path="",
        summary=text_parts["summary"],
        strengths=text_parts["strengths"],
        weaknesses=text_parts["weaknesses"],
        recommendations=text_parts["recommendations"],
    ))

    db.add(SessionInsight(
        session_id=session_id,
        data={**build_insights(segments, speech, nlp, scores, body, samples, profile),
              "transcript_source": transcript_source,
              **({"coach": coach} if coach else {})},
    ))

    db.commit()


def build_insights(
    segments: list[TranscriptSegment],
    speech: SpeechAnalysis,
    nlp: NLPAnalysis,
    scores: SessionScores,
    body: BodyLanguageAnalysis | None,
    samples: list[dict],
    profile: ScenarioProfile,
) -> dict:
    """The JSON document behind the analytics page."""
    from collections import Counter

    # Per-segment highlights: word indices (within the segment) that are disfluent.
    unclear_pos = {u.position for u in speech.unclear_words}
    # Unclear and Hindi marks go first so a real filler on the same word (a quiet "um") wins in the viewer.
    words = speech.full_text.split()
    all_hits = [FillerOccurrence(word=u.word, position=u.position, timestamp=u.timestamp, kind="unclear")
                for u in speech.unclear_words] + [
        FillerOccurrence(word=words[p], position=p, timestamp=0.0, kind="hindi")
        for p in sorted(hindi_word_positions(speech.full_text))
    ] + [
        h for h in detect_disfluencies(speech.full_text)
        if h.kind == "vocal" or not unclear_pos & set(range(h.position, h.position + len(h.word.split())))
    ]
    seg_ranges: list[tuple[int, int]] = []
    idx = 0
    for seg in segments:
        n = len(seg.text.strip().split())
        seg_ranges.append((idx, idx + n))
        idx += n
    transcript = []
    for seg, (a, b) in zip(segments, seg_ranges):
        marks = []
        for h in all_hits:
            if a <= h.position < b:
                marks.append({"index": h.position - a, "length": len(h.word.split()), "kind": h.kind, "word": h.word})
        transcript.append({"start": round(seg.start, 2), "end": round(seg.end, 2), "text": seg.text.strip(), "marks": marks})

    kinds = Counter(o.kind for o in speech.filler_occurrences)
    long_pauses = [p for p in speech.pauses if p.is_long]

    # Downsample the engagement timeline to <= 150 points for charting.
    step = max(1, len(samples) // 150)
    engagement_timeline = [
        {
            "t": round(s["t"], 1),
            "attention": round(float(s.get("attention") or 0), 1),
            "eye_contact": bool(s.get("eye_contact")),
            "posture": (s.get("body") or {}).get("posture"),
            "head_movement": (s.get("body") or {}).get("head_movement"),
        }
        for s in samples[::step]
    ]

    body_dict = None
    if body:
        body_dict = body.to_dict()
        body_dict.pop("feedback", None)

    return {
        "version": 2,
        "scenario": {
            "key": profile.key,
            "name": profile.display_name,
            "goal": profile.goal,
            "wpm_range": list(profile.wpm_range),
            "target_duration": list(profile.target_duration),
        },
        "speech": {
            "total_words": speech.total_words,
            "duration_seconds": round(speech.duration_seconds, 1),
            "words_per_minute": speech.words_per_minute,
            "articulation_rate": speech.articulation_rate,
            "pace_label": speech.pace_label,
            "pace_variability": speech.pace_variability,
            "filler_count": speech.filler_count,
            "fillers_per_minute": speech.fillers_per_minute,
            "filler_breakdown": speech.filler_breakdown(),
            "filler_kinds": {k: kinds.get(k, 0) for k in ("vocal", "verbal", "vague")},
            "hedge_count": len(speech.hedge_occurrences),
            "hedge_breakdown": dict(Counter(h.word for h in speech.hedge_occurrences).most_common()),
            "repetition_count": len(speech.repetition_occurrences),
            "pauses": {
                "count": len(speech.pauses),
                "long_count": len(long_pauses),
                "longest": max((p.duration for p in speech.pauses), default=0.0),
                "total_seconds": round(sum(p.duration for p in speech.pauses), 1),
            },
            "pace_timeline": [asdict(w) for w in speech.pace_timeline],
            "filler_timeline": [
                {"t": o.timestamp, "word": o.word, "kind": o.kind} for o in speech.filler_occurrences
            ],
            "filler_bursts": [
                {"t": t, "count": c, "words": w} for t, c, w in find_filler_bursts(speech.filler_occurrences)
            ],
            "filler_tolerance_per_min": profile.filler_tolerance_per_min,
            "unclear_words": [asdict(u) for u in speech.unclear_words],
            "bridges": [asdict(b) for b in speech.bridges],
            "slips_per_minute": speech.slips_per_minute,
            "hindi_share": speech.hindi_share,
        },
        "voice": asdict(speech.prosody) if speech.prosody else None,
        "body": body_dict,
        "engagement_timeline": engagement_timeline,
        "scores": {
            "pace": scores.pace_score,
            "body_language": scores.body_language_score,
            "content": scores.content_score,
        },
        "rubric": [asdict(r) for r in nlp.rubric],
        "rewrites": [asdict(r) for r in nlp.rewrites],
        "drills": nlp.drills,
        "suggestions": nlp.suggestions,
        "knowledge_gaps": nlp.knowledge_gap_notes,
        "keywords": nlp.topic_keywords,
        "coach_summary": nlp.coach_summary,
        "nlp_source": nlp.source,
        "transcript": transcript,
    }
