"""
Unit tests for the speech intelligence module.

These tests run without any model, database, or network connection.
They validate the analytics logic that processes Whisper output.
"""
import pytest

from app.intelligence.speech.analyser import (
    FILLER_PATTERNS,
    _classify_pace,
    _detect_fillers,
    _detect_pauses,
    analyse_speech,
    generate_speech_feedback,
)
from app.intelligence.types import TranscriptSegment


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------

def make_segment(text: str, start: float, end: float) -> TranscriptSegment:
    return TranscriptSegment(text=text, start=start, end=end, confidence=-0.3)


def sample_segments() -> list[TranscriptSegment]:
    """Three clean segments with no pauses — ~160 wpm, clean speech."""
    return [
        make_segment("Today I want to talk about effective communication in the workplace.", 0.0, 3.5),
        make_segment("Clear speech is essential for building trust and getting things done.", 3.7, 7.0),
        make_segment("When you speak clearly people understand your intentions immediately.", 7.2, 10.5),
    ]


def filler_heavy_segments() -> list[TranscriptSegment]:
    return [
        make_segment("Um so basically I think um the uh main idea is like um you know kind of unclear.", 0.0, 8.0),
        make_segment("Like basically what I mean is uh sort of along those lines I guess.", 8.2, 15.0),
    ]


# ---------------------------------------------------------------------------
# Pace classification
# ---------------------------------------------------------------------------

class TestClassifyPace:
    def test_slow(self):
        assert _classify_pace(90) == "slow"

    def test_normal_lower_boundary(self):
        assert _classify_pace(110) == "normal"

    def test_normal_middle(self):
        assert _classify_pace(140) == "normal"

    def test_normal_upper_boundary(self):
        assert _classify_pace(170) == "normal"

    def test_fast(self):
        assert _classify_pace(200) == "fast"

    def test_exactly_at_slow_threshold(self):
        # 110 is the boundary — should be normal
        assert _classify_pace(110) == "normal"

    def test_exactly_at_fast_threshold(self):
        # 170 is the boundary — should be normal
        assert _classify_pace(170) == "normal"


# ---------------------------------------------------------------------------
# Filler detection
# ---------------------------------------------------------------------------

class TestFillerDetection:
    def test_detects_basic_fillers(self):
        segs = [make_segment("um so uh like basically right you know", 0, 5)]
        results = _detect_fillers("um so uh like basically right you know", segs)
        words = {r.word for r in results}
        assert "um" in words
        assert "uh" in words
        assert "like" in words
        assert "basically" in words

    def test_case_insensitive(self):
        segs = [make_segment("UM Basically UH", 0, 3)]
        results = _detect_fillers("UM Basically UH", segs)
        assert len(results) == 3

    def test_no_fillers_in_clean_text(self):
        text = "The project deadline is next Friday and we need to deliver the report."
        segs = [make_segment(text, 0, 5)]
        results = _detect_fillers(text, segs)
        assert len(results) == 0

    def test_filler_within_sentence(self):
        text = "I think, um, that we should proceed."
        segs = [make_segment(text, 0, 3)]
        results = _detect_fillers(text, segs)
        assert any(r.word == "um" for r in results)

    def test_timestamps_are_non_negative(self):
        segs = sample_segments()
        full_text = " ".join(s.text for s in segs)
        results = _detect_fillers(full_text, segs)
        assert all(r.timestamp >= 0 for r in results)


# ---------------------------------------------------------------------------
# Pause detection
# ---------------------------------------------------------------------------

class TestPauseDetection:
    def test_detects_long_pause(self):
        segs = [
            make_segment("First part.", 0.0, 3.0),
            make_segment("Second part after a long pause.", 6.0, 9.0),
        ]
        pauses = _detect_pauses(segs)
        assert len(pauses) == 1
        assert pauses[0].duration == pytest.approx(3.0, abs=0.1)
        assert pauses[0].is_long is True

    def test_short_gap_not_a_pause(self):
        segs = [
            make_segment("First.", 0.0, 1.0),
            make_segment("Second.", 2.0, 3.0),   # 1s gap — below 1.5s threshold
        ]
        pauses = _detect_pauses(segs)
        assert len(pauses) == 0

    def test_exactly_at_pause_threshold(self):
        segs = [
            make_segment("A.", 0.0, 1.0),
            make_segment("B.", 2.5, 3.5),   # 1.5s — exactly at threshold
        ]
        pauses = _detect_pauses(segs)
        assert len(pauses) == 1

    def test_multiple_pauses(self):
        segs = [
            make_segment("One.", 0.0, 1.0),
            make_segment("Two.", 4.0, 5.0),    # 3s pause
            make_segment("Three.", 8.0, 9.0),  # 3s pause
        ]
        pauses = _detect_pauses(segs)
        assert len(pauses) == 2

    def test_empty_segments(self):
        assert _detect_pauses([]) == []

    def test_single_segment(self):
        segs = [make_segment("Just one segment.", 0, 5)]
        assert _detect_pauses(segs) == []


# ---------------------------------------------------------------------------
# Full analysis
# ---------------------------------------------------------------------------

class TestAnalyseSpeech:
    def test_clean_segments_give_reasonable_wpm(self):
        result = analyse_speech(sample_segments())
        # 3 segments × ~11 words = ~33 words over ~10.5s → ~188 wpm
        assert 100 < result.words_per_minute < 350
        assert result.total_words > 0
        assert result.duration_seconds > 0

    def test_empty_segments(self):
        result = analyse_speech([])
        assert result.total_words == 0
        assert result.words_per_minute == 0.0
        assert result.pace_label == "normal"

    def test_filler_heavy_gives_non_zero_count(self):
        result = analyse_speech(filler_heavy_segments())
        assert result.filler_count >= 5

    def test_full_text_is_joined_segments(self):
        segs = sample_segments()
        result = analyse_speech(segs)
        for seg in segs:
            assert seg.text in result.full_text


# ---------------------------------------------------------------------------
# Feedback generation
# ---------------------------------------------------------------------------

class TestGenerateFeedback:
    def test_fast_pace_gives_warning(self):
        from app.intelligence.types import SpeechAnalysis
        analysis = SpeechAnalysis(
            total_words=200, duration_seconds=40.0,
            words_per_minute=300.0, pace_label="fast",
        )
        events = generate_speech_feedback(analysis)
        assert any(e["category"] == "speaking_pace" for e in events)
        assert any(e["severity"] == "warning" for e in events)

    def test_clean_speech_gives_positive(self):
        from app.intelligence.types import SpeechAnalysis
        analysis = SpeechAnalysis(
            total_words=150, duration_seconds=60.0,
            words_per_minute=150.0, pace_label="normal",
        )
        events = generate_speech_feedback(analysis)
        assert any(e["severity"] == "positive" for e in events)

    def test_many_fillers_give_warning(self):
        result = analyse_speech(filler_heavy_segments())
        events = generate_speech_feedback(result)
        assert any(e["category"] == "filler_words" and e["severity"] == "warning" for e in events)

    def test_all_events_have_required_keys(self):
        result = analyse_speech(sample_segments())
        events = generate_speech_feedback(result)
        for ev in events:
            assert "category" in ev
            assert "severity" in ev
            assert "message" in ev
            assert "timestamp_offset" in ev
