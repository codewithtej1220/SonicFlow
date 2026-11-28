"""
Local clarity scoring — a fast heuristic pass that runs synchronously with
no network calls. Used for immediate session-end scoring and as a baseline
that the GPT enrichment (clarity_gpt.py) can refine.

The score is 0-100, higher = clearer. Penalties are applied for:
- Very short or very long average sentence length
- Excessive filler word density
- Repetition (same content word appearing very frequently)
- Low word variety (type-token ratio)
"""
import re
from collections import Counter

from app.intelligence.nlp.tokeniser import average_sentence_length, split_sentences, word_count

# Sentence length sweet-spot: 10-25 words.
IDEAL_MIN_WORDS = 10
IDEAL_MAX_WORDS = 25

# Filler word density: > 5 % of total words is penalised.
FILLER_DENSITY_THRESHOLD = 0.05


def compute_clarity_score(text: str, filler_count: int = 0) -> float:
    """
    Return a clarity score from 0 to 100.

    Args:
        text: Full transcript text.
        filler_count: Pre-computed filler word count from the speech analyser
                      (avoids re-running detection here).
    """
    if not text.strip():
        return 0.0

    sentences = split_sentences(text)
    total_words = word_count(text)

    if total_words < 5:
        return 30.0   # too short to score meaningfully

    score = 100.0

    # --- Sentence length penalty ---
    avg_len = average_sentence_length(sentences)
    if avg_len < IDEAL_MIN_WORDS:
        # Choppy — reduce by up to 20 pts
        penalty = (IDEAL_MIN_WORDS - avg_len) / IDEAL_MIN_WORDS * 20
        score -= min(penalty, 20)
    elif avg_len > IDEAL_MAX_WORDS:
        # Run-on — reduce by up to 15 pts
        penalty = (avg_len - IDEAL_MAX_WORDS) / IDEAL_MAX_WORDS * 15
        score -= min(penalty, 15)

    # --- Filler word density penalty (up to 25 pts) ---
    filler_density = filler_count / total_words if total_words else 0.0
    if filler_density > FILLER_DENSITY_THRESHOLD:
        excess = filler_density - FILLER_DENSITY_THRESHOLD
        penalty = min(excess / 0.15 * 25, 25)
        score -= penalty

    # --- Vocabulary richness (type-token ratio, up to 15 pt penalty) ---
    words_lower = [w.lower().strip(".,!?;:'\"") for w in text.split()]
    unique = len(set(words_lower))
    ttr = unique / len(words_lower) if words_lower else 1.0
    # TTR < 0.4 is low richness; penalise linearly
    if ttr < 0.40:
        penalty = (0.40 - ttr) / 0.40 * 15
        score -= min(penalty, 15)

    # --- Repetition penalty: any content word > 8% of total words (up to 10 pts) ---
    common = [w for w, _ in Counter(words_lower).most_common(3)]
    for w in common:
        if len(w) <= 3:   # skip short function words
            continue
        freq = words_lower.count(w) / len(words_lower)
        if freq > 0.08:
            score -= min((freq - 0.08) / 0.08 * 10, 10)

    return round(max(0.0, min(score, 100.0)), 1)


def detect_vague_statements(sentences: list[str]) -> list[str]:
    """
    Rule-based detection of vague statements that suggest a knowledge gap or
    incomplete explanation. Returns a list of flagged sentences.
    """
    VAGUE_PATTERNS = re.compile(
        r"\b(something like|kind of|sort of|i guess|i think|maybe|probably|"
        r"i'm not sure|not exactly|basically it's|it's complicated|"
        r"you know what i mean|et cetera|and so on|and stuff)\b",
        re.IGNORECASE,
    )
    return [s for s in sentences if VAGUE_PATTERNS.search(s)]
