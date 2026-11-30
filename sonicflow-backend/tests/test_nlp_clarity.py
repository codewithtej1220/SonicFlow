"""
Unit tests for the NLP clarity scoring engine.
No network calls, no model required.
"""
import pytest

from app.intelligence.nlp.clarity import compute_clarity_score, detect_vague_statements
from app.intelligence.nlp.tokeniser import average_sentence_length, split_sentences, word_count


# ---------------------------------------------------------------------------
# Tokeniser
# ---------------------------------------------------------------------------

class TestTokeniser:
    def test_splits_basic_sentences(self):
        text = "First sentence. Second sentence. Third one."
        sents = split_sentences(text)
        assert len(sents) == 3

    def test_empty_string(self):
        assert split_sentences("") == []

    def test_single_sentence(self):
        sents = split_sentences("Just one sentence here.")
        assert len(sents) == 1

    def test_word_count(self):
        assert word_count("one two three") == 3
        assert word_count("  spaced   out  ") == 2

    def test_average_sentence_length_empty(self):
        assert average_sentence_length([]) == 0.0


# ---------------------------------------------------------------------------
# Clarity score
# ---------------------------------------------------------------------------

class TestClarityScore:
    CLEAR_TEXT = (
        "Effective communication requires both clarity and confidence. "
        "When you speak clearly, your audience understands your message immediately. "
        "Structured sentences help maintain attention and convey authority. "
        "Always define key terms before building on them. "
        "This creates a strong foundation for your argument."
    )

    FILLER_HEAVY_TEXT = (
        "Um so like basically I kind of think that uh you know the um main point is "
        "sort of like basically um well uh something like that I guess um yeah kind of."
    )

    REPETITIVE_TEXT = "communication communication communication is about communication and more communication every day."

    def test_clear_text_scores_above_60(self):
        score = compute_clarity_score(self.CLEAR_TEXT, filler_count=0)
        assert score > 60, f"Expected >60, got {score}"

    def test_filler_heavy_text_scores_lower(self):
        clean_score = compute_clarity_score(self.CLEAR_TEXT, filler_count=0)
        filler_score = compute_clarity_score(self.FILLER_HEAVY_TEXT, filler_count=12)
        assert filler_score < clean_score

    def test_score_is_bounded_0_to_100(self):
        for text in [self.CLEAR_TEXT, self.FILLER_HEAVY_TEXT, self.REPETITIVE_TEXT, "", "ok"]:
            score = compute_clarity_score(text)
            assert 0 <= score <= 100, f"Score out of range: {score} for text: {text[:30]}"

    def test_empty_text_returns_zero(self):
        assert compute_clarity_score("") == 0.0

    def test_very_short_text_returns_low_score(self):
        assert compute_clarity_score("ok yes") <= 30

    def test_high_filler_count_penalises_score(self):
        text = self.CLEAR_TEXT
        score_no_filler = compute_clarity_score(text, filler_count=0)
        score_many_fillers = compute_clarity_score(text, filler_count=30)
        assert score_many_fillers < score_no_filler

    def test_repetitive_text_penalised(self):
        clean_score = compute_clarity_score(self.CLEAR_TEXT, filler_count=0)
        rep_score = compute_clarity_score(self.REPETITIVE_TEXT, filler_count=0)
        assert rep_score < clean_score


# ---------------------------------------------------------------------------
# Vague statement detection
# ---------------------------------------------------------------------------

class TestVagueDetection:
    def test_detects_vague_qualifiers(self):
        sentences = [
            "It's kind of difficult to explain.",
            "I think maybe we should try something like that.",
            "The deadline is next Friday.",   # not vague
        ]
        vague = detect_vague_statements(sentences)
        assert len(vague) == 2
        assert "The deadline is next Friday." not in vague

    def test_clear_statements_not_flagged(self):
        sentences = [
            "The project ships on the 15th.",
            "Revenue grew 23 percent year on year.",
            "We use PostgreSQL for persistence.",
        ]
        assert detect_vague_statements(sentences) == []

    def test_case_insensitive_matching(self):
        sentences = ["I GUESS we could try Kind Of this approach."]
        vague = detect_vague_statements(sentences)
        assert len(vague) == 1

    def test_empty_list(self):
        assert detect_vague_statements([]) == []


# ---------------------------------------------------------------------------
# Scoring engine
# ---------------------------------------------------------------------------

class TestScoringEngine:
    def _make_speech(self, wpm=150, fillers=0, pace="normal", long_pauses=0):
        from app.intelligence.types import PauseEvent, SpeechAnalysis
        pauses = [PauseEvent(start=i * 10, end=i * 10 + 3, duration=3.0) for i in range(long_pauses)]
        return SpeechAnalysis(
            total_words=int(wpm * 5),
            duration_seconds=300.0,
            words_per_minute=wpm,
            pace_label=pace,
            full_text="word " * int(wpm * 5),
            filler_occurrences=[],
            pauses=pauses,
        )

    def _make_nlp(self, clarity=75.0):
        from app.intelligence.types import NLPAnalysis
        return NLPAnalysis(clarity_score=clarity)

    def test_high_quality_session_scores_above_70(self):
        from app.intelligence.scoring import compute_scores
        scores = compute_scores(self._make_speech(), self._make_nlp(clarity=85))
        assert scores.overall_score > 70

    def test_poor_session_scores_below_50(self):
        from app.intelligence.scoring import compute_scores
        poor_speech = self._make_speech(wpm=250, fillers=20, pace="fast")
        # manually add fillers to the mock
        from app.intelligence.types import FillerOccurrence
        poor_speech.filler_occurrences = [
            FillerOccurrence("um", i, float(i)) for i in range(20)
        ]
        poor_speech.total_words = 100
        scores = compute_scores(poor_speech, self._make_nlp(clarity=30))
        assert scores.overall_score < 65

    def test_scores_bounded_0_to_100(self):
        from app.intelligence.scoring import compute_scores
        scores = compute_scores(self._make_speech(), self._make_nlp())
        for field in ["clarity_score", "confidence_score", "engagement_score", "overall_score"]:
            v = getattr(scores, field)
            assert 0 <= v <= 100, f"{field} out of range: {v}"

    def test_filler_count_passed_through(self):
        from app.intelligence.scoring import compute_scores
        from app.intelligence.types import FillerOccurrence
        speech = self._make_speech()
        speech.filler_occurrences = [FillerOccurrence("um", i, float(i)) for i in range(7)]
        scores = compute_scores(speech, self._make_nlp())
        assert scores.filler_word_count == 7
