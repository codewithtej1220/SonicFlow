"""Indian fillers, unclear-word flags and bridge detection (no model, DB or network)."""
import asyncio

from app.intelligence.speech.analyser import analyse_speech
from app.intelligence.speech.bridges import find_bridges, translate_bridges
from app.intelligence.speech.fillers import detect_disfluencies
from app.intelligence.types import TranscriptSegment, WordTiming


def _words(text: str) -> list[tuple[str, str]]:
    return [(o.word, o.kind) for o in detect_disfluencies(text)]


def test_indian_fillers_are_verbal():
    assert _words("Matlab, solar panels are, what to say, very useful, na?") == [
        ("matlab", "verbal"), ("what to say", "verbal"), ("na", "verbal"),
    ]
    assert _words("Panels kya bolun bahut costly hain na.") == [("kya bolun", "verbal"), ("na", "verbal")]
    assert _words("Solar cells मतलब sunlight absorb करते हैं।") == [("मतलब", "verbal")]


def test_real_uses_are_not_fillers():
    assert _words("Iska matlab hai energy saving.") == []
    assert _words("I said no to him.") == []
    assert _words("It is correct, no?") == [("no", "verbal")]


def _segment() -> TranscriptSegment:
    probs = [("So", 0.9), ("basically,", 0.4), ("solar", 0.95), ("panels", 0.3), ("are,", 0.9), ("um,", 0.2), ("efficient.", 0.9)]
    words = [WordTiming(word=w, start=i * 0.5, end=i * 0.5 + 0.4, probability=p) for i, (w, p) in enumerate(probs)]
    return TranscriptSegment(text=" ".join(w for w, _ in probs), start=0.0, end=3.5, words=words)


def test_unclear_words_are_flagged_and_not_scored():
    speech = analyse_speech([_segment()])
    assert [(u.word, u.probability) for u in speech.unclear_words] == [("basically,", 0.4), ("panels", 0.3)]
    fillers = [f.word for f in speech.filler_occurrences]
    assert "basically" not in fillers   # misheard, so not held against the speaker
    assert "um" in fillers              # quiet "um" is still a real filler, not "unclear"


def test_bridges_found_only_for_real_slips():
    text = ("Today I will talk about solar energy. Matlab ye cells sunlight ko absorb karte hain. "
            "यह बहुत सस्ता है। I met Kiran at the lab.")
    bridges = find_bridges(text)
    assert [(b.original, b.kind) for b in bridges] == [
        ("Matlab ye cells sunlight ko absorb karte hain.", "mixed"),
        ("यह बहुत सस्ता है।", "hindi"),
    ]
    assert bridges[0].hints["karte"] == "do" and bridges[0].english is None


def test_translation_without_key_keeps_hints(monkeypatch):
    from app.config import settings
    monkeypatch.setattr(settings, "OPENAI_API_KEY", None)
    bridges = asyncio.run(translate_bridges(find_bridges("Ye bahut accha hai.")))
    assert bridges[0].english is None and bridges[0].hints["bahut"] == "very"
