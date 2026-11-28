"""
Sentence tokenisation with a spaCy primary path and a robust regex fallback.

The spaCy `en_core_web_sm` model needs to be downloaded once:
    python -m spacy download en_core_web_sm

In environments where that download hasn't happened (CI, sandbox), the regex
fallback is used automatically — the output is slightly less accurate around
abbreviations but good enough for clarity scoring.
"""
import logging
import re

log = logging.getLogger(__name__)

_nlp = None


def _get_nlp():
    global _nlp
    if _nlp is not None:
        return _nlp
    try:
        import spacy
        _nlp = spacy.load("en_core_web_sm")
        log.debug("spaCy en_core_web_sm loaded.")
    except (ImportError, OSError):  # spaCy is optional; the Docker image ships without it
        log.warning(
            "spaCy model 'en_core_web_sm' not found. "
            "Run: python -m spacy download en_core_web_sm\n"
            "Falling back to regex sentence splitter."
        )
        _nlp = None
    return _nlp


# Simple but robust regex fallback:
# Split on '. ', '! ', '? ' followed by a capital letter or end-of-string.
_SENT_RE = re.compile(r"(?<=[.!?])\s+(?=[A-Z])")


def split_sentences(text: str) -> list[str]:
    """Return a list of sentences from `text`."""
    if not text.strip():
        return []
    nlp = _get_nlp()
    if nlp is not None:
        doc = nlp(text)
        return [str(sent).strip() for sent in doc.sents if sent.text.strip()]
    # Regex fallback
    raw = _SENT_RE.split(text.strip())
    return [s.strip() for s in raw if s.strip()]


def word_count(text: str) -> int:
    return len(text.split())


def average_sentence_length(sentences: list[str]) -> float:
    if not sentences:
        return 0.0
    counts = [word_count(s) for s in sentences]
    return sum(counts) / len(counts)
