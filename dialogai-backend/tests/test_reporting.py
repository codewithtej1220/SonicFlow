"""
Unit tests for the reporting module (PDF + CSV generators).
No DB, no network — pure output validation.
"""
import pytest

from app.reporting.csv_generator import build_csv
from app.reporting.pdf_generator import build_pdf

# ---- Shared fixtures ----

SESSION_ID = "bffaea42-e714-4f05-9063-e0774c43388a"

SCORES = {
    "overall": 73.5,
    "clarity": 84.1,
    "confidence": 58.2,
    "engagement": 65.0,
    "filler_count": 16,
    "wpm": 154.0,
}

REPORT_TEXT = {
    "summary": "Overall score: 74/100.",
    "strengths": "Good pace (154 wpm).",
    "weaknesses": "Too many fillers (16).",
    "recommendations": "Pause instead of filling.",
}

FEEDBACK = [
    {
        "timestamp_offset_seconds": 0.0,
        "category": "filler_words",
        "severity": "warning",
        "message": "16 filler words detected.",
        "source_module": "speech_analyser",
    },
    {
        "timestamp_offset_seconds": 28.0,
        "category": "general",
        "severity": "positive",
        "message": "Good pace.",
        "source_module": "speech_analyser",
    },
]


class TestPDFGenerator:
    def _build(self, **overrides):
        kwargs = dict(
            session_id=SESSION_ID,
            scenario_name="Interview Simulation",
            started_at="2026-06-22T10:30:00Z",
            duration_seconds=645,
            scores=SCORES,
            report_text=REPORT_TEXT,
            feedback_events=FEEDBACK,
        )
        kwargs.update(overrides)
        return build_pdf(**kwargs)

    def test_returns_bytes(self):
        result = self._build()
        assert isinstance(result, bytes)

    def test_valid_pdf_header(self):
        result = self._build()
        assert result[:4] == b"%PDF", "Must start with %PDF magic bytes"

    def test_non_empty(self):
        result = self._build()
        assert len(result) > 1000, "PDF should be at least 1 KB"

    def test_contains_brand_name(self):
        result = self._build()
        assert b"SonicFlow Session Report" in result
        assert b"/Author (SonicFlow)" in result
        assert b"DialogAI" not in result

    def test_empty_feedback_still_builds(self):
        result = self._build(feedback_events=[])
        assert result[:4] == b"%PDF"

    def test_zero_scores_still_builds(self):
        zero = {k: 0 for k in SCORES}
        result = self._build(scores=zero)
        assert result[:4] == b"%PDF"

    def test_none_duration_still_builds(self):
        result = self._build(duration_seconds=None)
        assert result[:4] == b"%PDF"

    def test_max_feedback_capped_at_40(self):
        # Should not raise even with 100 events
        many = [
            {
                "timestamp_offset_seconds": float(i),
                "category": "general",
                "severity": "info",
                "message": f"Event {i}",
                "source_module": "test",
            }
            for i in range(100)
        ]
        result = self._build(feedback_events=many)
        assert result[:4] == b"%PDF"

    def test_all_severity_colors_valid(self):
        """Ensure all three severity types generate valid PDFs (hex color bug check)."""
        for sev in ("warning", "positive", "info"):
            events = [{"timestamp_offset_seconds": 0.0, "category": "general",
                       "severity": sev, "message": "Test.", "source_module": "test"}]
            result = self._build(feedback_events=events)
            assert result[:4] == b"%PDF", f"Failed for severity: {sev}"


class TestCSVGenerator:
    def _build(self, **overrides):
        kwargs = dict(
            session_id=SESSION_ID,
            scenario_name="Interview Simulation",
            started_at="2026-06-22T10:30:00Z",
            duration_seconds=645,
            scores=SCORES,
            report_text=REPORT_TEXT,
            feedback_events=FEEDBACK,
        )
        kwargs.update(overrides)
        return build_csv(**kwargs)

    def test_returns_bytes(self):
        assert isinstance(self._build(), bytes)

    def test_utf8_bom_present(self):
        result = self._build()
        # BOM for Excel compatibility
        assert result[:3] == b"\xef\xbb\xbf"

    def test_contains_session_id(self):
        result = self._build()
        assert SESSION_ID.encode() in result

    def test_contains_all_score_keys(self):
        result = self._build()
        decoded = result.decode("utf-8-sig")
        for key in ("Overall", "Clarity", "Confidence", "Engagement",
                    "Filler words", "Words per minute"):
            assert key in decoded, f"Missing score row: {key}"

    def test_score_values_present(self):
        result = self._build()
        decoded = result.decode("utf-8-sig")
        assert "73.5" in decoded   # overall
        assert "84.1" in decoded   # clarity
        assert "16" in decoded     # filler count

    def test_feedback_events_in_csv(self):
        result = self._build()
        decoded = result.decode("utf-8-sig")
        assert "filler_words" in decoded
        assert "16 filler words detected." in decoded

    def test_empty_feedback_still_builds(self):
        result = self._build(feedback_events=[])
        assert len(result) > 100

    def test_sections_present(self):
        result = self._build()
        decoded = result.decode("utf-8-sig")
        for section in ("SCORES", "REPORT", "FEEDBACK TIMELINE"):
            assert section in decoded, f"Missing section: {section}"

    def test_none_duration_handled(self):
        result = self._build(duration_seconds=None)
        assert isinstance(result, bytes)
