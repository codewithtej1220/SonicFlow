"""
Tests for the coaching upgrade: context-aware disfluency detection, prosody,
body-language analysis, scenario rubric/rewrites, scenario-weighted scoring,
and an end-to-end pipeline run against a throwaway SQLite database.
"""
import asyncio
import uuid

import numpy as np
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.intelligence.nlp.coach import build_rewrites, evaluate_rubric, improve_sentence
from app.intelligence.scenarios import PROFILES, get_profile
from app.intelligence.scoring import compute_scores
from app.intelligence.speech.analyser import analyse_speech, find_filler_bursts, generate_speech_feedback
from app.intelligence.speech.fillers import detect_disfluencies
from app.intelligence.speech.prosody import SR, analyse_signal
from app.intelligence.types import FillerOccurrence, NLPAnalysis, TranscriptSegment, WordTiming
from app.intelligence.vision.body_language import analyse_body_language


def kinds(text: str) -> list[tuple[str, str]]:
    return [(o.word, o.kind) for o in detect_disfluencies(text)]


# ---------------------------------------------------------------------------
# Disfluency detection
# ---------------------------------------------------------------------------

class TestContextAwareFillers:
    @pytest.mark.parametrize("text", [
        "I would like to talk about the right approach.",
        "Do you know what I mean?",
        "What kind of tool is it?",
        "You know the answer. I mean it.",
        "The results look like a big win.",
        "The project deadline is next Friday and we need to deliver the report.",
    ])
    def test_real_uses_are_not_fillers(self, text):
        assert [k for k in kinds(text) if k[1] in ("vocal", "verbal", "vague")] == []

    def test_comma_isolated_like_is_filler(self):
        assert ("like", "verbal") in kinds("It was, like, really hard.")

    def test_tag_question_right_is_filler(self):
        assert ("right", "verbal") in kinds("The plan is solid, right?")

    def test_you_know_tag_is_filler(self):
        assert ("you know", "verbal") in kinds("We shipped it, you know, on time.")

    def test_vague_trailers(self):
        found = kinds("We tested it and stuff. We had like 20 people or something.")
        assert ("and stuff", "vague") in found
        assert ("or something", "vague") in found
        assert ("like", "verbal") in found   # approximation "like 20"

    def test_hedges_tracked_separately(self):
        found = kinds("I guess we could maybe kind of try it.")
        assert ("i guess", "hedge") in found
        assert ("maybe", "hedge") in found
        assert ("kind of", "hedge") in found

    def test_repetition(self):
        assert ("the", "repetition") in kinds("We fixed the the bug.")

    def test_vocal_variants(self):
        found = kinds("Umm, uhh, hmm, erm, okay.")
        assert sum(1 for _, k in found if k == "vocal") == 4


class TestSpeechAnalysisV2:
    def _segments_with_words(self):
        text = "So, um, I think we should, like, ship it. Um, uh, basically, you know, it works."
        words = text.split()
        timings = [WordTiming(w, i * 0.4, i * 0.4 + 0.3) for i, w in enumerate(words)]
        return [TranscriptSegment(text=text, start=0.0, end=timings[-1].end, words=timings)]

    def test_word_timings_drive_filler_timestamps(self):
        speech = analyse_speech(self._segments_with_words())
        ts = [f.timestamp for f in speech.filler_occurrences]
        assert ts == sorted(ts)
        assert ts[-1] > 3.0  # later fillers get later timestamps, not a segment mid-point

    def test_filler_burst_detected(self):
        speech = analyse_speech(self._segments_with_words())
        bursts = find_filler_bursts(speech.filler_occurrences)
        assert bursts and bursts[0][1] >= 3

    def test_burst_feedback_is_timestamped(self):
        speech = analyse_speech(self._segments_with_words())
        events = generate_speech_feedback(speech)
        assert any("cluster" in e["message"] for e in events)

    def test_scenario_pace_range_applies(self):
        seg = [TranscriptSegment(text="word " * 155, start=0.0, end=60.0)]
        # 155 wpm: fine for a meeting (130-170), fast for public speaking (110-150)
        assert analyse_speech(seg, PROFILES["meeting_simulation"].wpm_range).pace_label == "normal"
        assert analyse_speech(seg, PROFILES["public_speaking"].wpm_range).pace_label == "fast"

    def test_pace_timeline(self):
        seg = [TranscriptSegment(text="word " * 100, start=0.0, end=45.0)]
        speech = analyse_speech(seg)
        assert len(speech.pace_timeline) == 3
        assert all(w.wpm > 0 for w in speech.pace_timeline)


# ---------------------------------------------------------------------------
# Prosody
# ---------------------------------------------------------------------------

def _tone(freqs: np.ndarray, amp: float = 0.3) -> np.ndarray:
    phase = 2 * np.pi * np.cumsum(freqs) / SR
    return (amp * np.sin(phase)).astype(np.float32)


class TestProsody:
    def test_flat_pitch_is_monotone(self):
        sig = _tone(np.full(SR * 4, 140.0))
        pr = analyse_signal(sig)
        assert pr is not None
        assert pr.is_monotone
        assert pr.pitch_median_hz == pytest.approx(140, rel=0.08)

    def test_varied_pitch_is_expressive(self):
        t = np.arange(SR * 4) / SR
        sig = _tone(160 + 60 * np.sin(2 * np.pi * 0.5 * t))
        pr = analyse_signal(sig)
        assert pr is not None
        assert not pr.is_monotone
        assert pr.pitch_variability_st > 2.0

    def test_silence_returns_none(self):
        assert analyse_signal(np.zeros(SR * 3, dtype=np.float32)) is None


# ---------------------------------------------------------------------------
# Body language
# ---------------------------------------------------------------------------

def _sample(t, eye=True, att=85, **body):
    base = {"face_present": 1.0, "head_movement": 5.0, "body_visible": 1.0, "posture": 85,
            "gesture": 0.3, "fidget": 0.0, "face_touch": 0, "arms_crossed": 0.0}
    base.update(body)
    return {"t": t, "eye_contact": eye, "attention": att, "expression": "neutral",
            "yaw": 0.0, "pitch": 0.0, "body": base}


class TestBodyLanguage:
    def test_good_session(self):
        samples = [_sample(i * 2.0) for i in range(30)]
        body = analyse_body_language(samples)
        assert body.eye_contact_rate == 1.0
        assert body.body_language_score > 80
        assert any(e["severity"] == "positive" for e in body.feedback)

    def test_looking_away_is_timestamped(self):
        samples = [_sample(i * 2.0, eye=not (10 <= i < 15), att=40 if 10 <= i < 15 else 85) for i in range(30)]
        body = analyse_body_language(samples)
        away = [e for e in body.feedback if e["category"] == "eye_contact" and e["severity"] == "warning"]
        assert away and away[0]["timestamp_offset"] == 20.0

    def test_nervous_signals_lower_score(self):
        calm = analyse_body_language([_sample(i * 2.0) for i in range(30)])
        nervous = analyse_body_language(
            [_sample(i * 2.0, fidget=0.6, face_touch=1 if i % 5 == 0 else 0, posture=45, slouch=1.0,
                     head_movement=40.0) for i in range(30)]
        )
        assert nervous.body_language_score < calm.body_language_score - 20
        cats = {e["category"] for e in nervous.feedback}
        assert {"gestures", "posture", "head_movement"} <= cats

    def test_no_samples(self):
        assert analyse_body_language([]) is None


# ---------------------------------------------------------------------------
# Coaching
# ---------------------------------------------------------------------------

class TestCoaching:
    def test_rewrite_removes_fillers_and_hedges(self):
        improved, changes = improve_sentence("So, um, basically I think we should, you know, kind of ship it.")
        assert improved == "We should ship it."
        assert any("filler" in c for c in changes)

    def test_rewrite_keeps_statement_punctuation(self):
        improved, _ = improve_sentence("It was, like, really hard, you know?")
        assert improved == "It was really hard."

    def test_build_rewrites_uses_real_sentences(self):
        text = "Um, so basically the API was, like, slow. We fixed it. I guess it was kind of a cache issue."
        rewrites = build_rewrites(text)
        assert rewrites
        assert all(r.original in text for r in rewrites)

    def test_interview_star_rubric(self):
        strong = ("At my last job the challenge was slow deploys. I built a pipeline and I automated tests. "
                  "As a result we cut deploy time by 60 percent. I learned to measure first.")
        weak = "I like working with people and I am a hard worker."
        profile = get_profile("interview_simulation")
        s_scores = {r.id: r.score for r in evaluate_rubric(strong, profile)}
        w_scores = {r.id: r.score for r in evaluate_rubric(weak, profile)}
        assert all(v >= 85 for v in s_scores.values())
        assert w_scores["result"] < 50

    @pytest.mark.parametrize("key", list(PROFILES))
    def test_every_scenario_has_rubric_and_weights(self, key):
        p = PROFILES[key]
        assert len(p.rubric) >= 3
        assert abs(sum(p.weights.values()) - 1.0) < 0.01
        for c in p.rubric:
            c.compiled()  # patterns compile


# ---------------------------------------------------------------------------
# Scoring
# ---------------------------------------------------------------------------

class TestScenarioScoring:
    def _speech(self):
        return analyse_speech([TranscriptSegment(text="word " * 140, start=0.0, end=60.0)])

    def test_missing_body_does_not_drag_score(self):
        nlp = NLPAnalysis(clarity_score=85, content_score=85)
        with_neutral = compute_scores(self._speech(), nlp, 50.0, profile=get_profile("presentation_practice"))
        without = compute_scores(self._speech(), nlp, 50.0, profile=get_profile("presentation_practice"),
                                 has_engagement=False)
        assert without.overall_score > with_neutral.overall_score

    def test_body_and_content_scores_reported(self):
        body = analyse_body_language([_sample(i * 2.0) for i in range(20)])
        scores = compute_scores(self._speech(), NLPAnalysis(clarity_score=80, content_score=70),
                                body=body, profile=get_profile("public_speaking"))
        assert scores.body_language_score is not None
        assert scores.content_score == 70
        assert 0 <= scores.overall_score <= 100

    def test_hedging_lowers_confidence(self):
        clean = self._speech()
        hedgy = self._speech()
        hedgy.hedge_occurrences = [FillerOccurrence("i guess", i, float(i), "hedge") for i in range(12)]
        nlp = NLPAnalysis(clarity_score=80)
        assert compute_scores(hedgy, nlp).confidence_score < compute_scores(clean, nlp).confidence_score


# ---------------------------------------------------------------------------
# End-to-end pipeline
# ---------------------------------------------------------------------------

def test_pipeline_end_to_end(tmp_path, monkeypatch):
    from app.database import Base
    from app.intelligence import pipeline
    from app.models import (
        CommunicationScore, CommunicationSession, EngagementMetric, FeedbackLog, Report,
        Scenario, ScenarioType, SessionInsight, SessionStatus, User,
    )

    monkeypatch.setattr("app.intelligence.nlp.gpt_analyser.settings.OPENAI_API_KEY", None)
    engine = create_engine(f"sqlite:///{tmp_path / 'e2e.db'}")
    Base.metadata.create_all(engine)
    db = sessionmaker(bind=engine)()

    user = User(email="t@example.com", full_name="T", hashed_password="x")
    scenario = Scenario(type=ScenarioType.INTERVIEW_SIMULATION, display_name="Interview Simulation")
    db.add_all([user, scenario])
    db.flush()
    session = CommunicationSession(user_id=user.id, scenario_id=scenario.id, status=SessionStatus.COMPLETED,
                                   analysis_status="processing")
    db.add(session)
    db.flush()
    for i in range(20):
        db.add(EngagementMetric(session_id=session.id, timestamp_offset_seconds=i * 2.0,
                                eye_contact_detected=i < 14, attention_score=80, facial_expression="neutral",
                                head_pose_yaw=0, head_pose_pitch=0,
                                body_metrics={"face_present": 1, "body_visible": 1, "posture": 80,
                                              "gesture": 0.3, "head_movement": 6}))
    db.commit()

    segments = [
        TranscriptSegment("Um, so at my last job the challenge was, like, slow deploys.", 0.0, 5.0),
        TranscriptSegment("I built a pipeline and I automated the tests, you know.", 5.5, 10.0),
        TranscriptSegment("As a result we cut deploy time by 60 percent. I learned a lot.", 13.0, 18.0),
    ]
    asyncio.run(pipeline._analyse_async(session.id, segments, db, "Interview Simulation", 50.0,
                                        "interview_simulation", None))

    db.expire_all()
    assert db.get(CommunicationSession, session.id).analysis_status == "done"
    score = db.query(CommunicationScore).filter_by(session_id=session.id).one()
    assert score.body_language_score is not None and score.content_score is not None
    assert db.query(Report).filter_by(session_id=session.id).one().summary
    insight = db.query(SessionInsight).filter_by(session_id=session.id).one().data
    assert insight["scenario"]["key"] == "interview_simulation"
    assert insight["speech"]["filler_count"] >= 3
    assert {r["id"] for r in insight["rubric"]} == {"situation", "action", "result", "reflection"}
    assert insight["transcript"][0]["marks"]
    assert insight["body"]["eye_contact_rate"] == pytest.approx(0.7)
    assert db.query(FeedbackLog).filter_by(session_id=session.id, source_module="body_language").count() > 0

    # Re-running is idempotent and keeps live-coach events.
    db.add(FeedbackLog(session_id=session.id, category="eye_contact", severity="warning",
                       message="live", timestamp_offset_seconds=3.0, source_module="live_coach"))
    db.commit()
    asyncio.run(pipeline._analyse_async(session.id, segments, db, "Interview Simulation", 50.0,
                                        "interview_simulation", None))
    assert db.query(CommunicationScore).filter_by(session_id=session.id).count() == 1
    assert db.query(FeedbackLog).filter_by(session_id=session.id, source_module="live_coach").count() == 1


def test_pipeline_marks_failed_on_silence(tmp_path):
    from app.database import Base
    from app.intelligence import pipeline
    from app.models import CommunicationSession, Scenario, ScenarioType, SessionStatus, User

    engine = create_engine(f"sqlite:///{tmp_path / 'silent.db'}")
    Base.metadata.create_all(engine)
    db = sessionmaker(bind=engine)()
    user = User(email="s@example.com", full_name="S", hashed_password="x")
    scenario = Scenario(type=ScenarioType.CASUAL_CONVERSATION, display_name="Casual")
    db.add_all([user, scenario])
    db.flush()
    session = CommunicationSession(id=uuid.uuid4(), user_id=user.id, scenario_id=scenario.id,
                                   status=SessionStatus.COMPLETED)
    db.add(session)
    db.commit()

    asyncio.run(pipeline._analyse_async(session.id, [], db, "Casual", 50.0, "casual_conversation", None))
    db.expire_all()
    s = db.get(CommunicationSession, session.id)
    assert s.analysis_status == "failed"
    assert "No speech" in s.analysis_error


class TestHallucinationFilter:
    def test_trailing_thank_you_dropped(self):
        from app.intelligence.speech.transcriber import is_likely_hallucination
        # Measured from a real faster-whisper run over trailing silence.
        assert is_likely_hallucination(-1.17, 0.426, [0.4, 0.01, 0.97, 0.2, 0.99][-4:], 4, 0.3)

    def test_real_speech_kept(self):
        from app.intelligence.speech.transcriber import is_likely_hallucination
        assert not is_likely_hallucination(-0.07, 0.008, [0.99] * 40, 60, 22.3)
        # A genuinely spoken "Thank you very much" at the end of a talk.
        assert not is_likely_hallucination(-0.25, 0.05, [0.9, 0.95, 0.9, 0.97], 4, 1.4)
