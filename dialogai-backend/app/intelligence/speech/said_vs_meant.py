"""
Said vs meant: compare what the speaker said (raw Whisper transcript, every
filler kept) with what they meant (the corrected text, which they can edit).

The gap is the share of spoken words that didn't survive into the corrected
version: fillers, repeats, false starts. Watching it shrink across attempts
is the progress signal. Capitals and punctuation are shown but don't count.
"""
import re
from dataclasses import dataclass, field
from difflib import SequenceMatcher

from app.intelligence.speech.fillers import detect_disfluencies
from app.intelligence.types import FILLER_KINDS

_WORD_RE = re.compile(r"[A-Za-z0-9ऀ-ॣ०-ॿ'’]+")   # "।" ends a sentence, so it isn't part of a word


@dataclass
class Part:
    """A run of text with one kind of change; each filler gets its own. Joining every `said` (or `meant`) gives the full text."""
    kind: str    # "same" | "filler" | "removed" | "changed" | "added" | "punctuation"
    said: str    # "" when words were added
    meant: str   # "" when words were removed


@dataclass
class SaidVsMeant:
    gap_percent: float
    raw_words: int
    clean_words: int
    parts: list[Part] = field(default_factory=list)


def _words(text: str) -> tuple[list[str], list[int], list[str]]:
    """Words to match on, where each one starts, and the original text cut at those points."""
    found = list(_WORD_RE.finditer(text))
    starts = [m.start() for m in found]
    pieces = [text[a:b] for a, b in zip([0] + starts[1:], starts[1:] + [len(text)])]
    return [m[0].lower().replace("’", "'") for m in found], starts, pieces


def _filler_words(text: str, starts: list[int], unclear: set[int]) -> dict[int, int]:
    """Which of the words starting at `starts` are fillers, and which filler each belongs to."""
    words = list(re.finditer(r"\S+", text))   # same positions as text.split()
    spans = [
        (words[h.position].start(), words[h.position + len(h.word.split()) - 1].end())
        for h in detect_disfluencies(text)
        # Same rule as the scores: a misheard word never counts, but a quiet "um" does.
        if h.kind in FILLER_KINDS
        and (h.kind == "vocal" or not unclear & set(range(h.position, h.position + len(h.word.split()))))
    ]
    return {i: n for n, (a, b) in enumerate(spans) for i, start in enumerate(starts) if a <= start < b}


def compare(raw_text: str, clean_text: str, unclear: set[int] = frozenset()) -> SaidVsMeant:
    """`unclear` holds the positions in raw_text.split() of words Whisper wasn't sure about."""
    raw, starts, said = _words(raw_text)
    clean, _, meant = _words(clean_text)
    if not raw:
        return SaidVsMeant(gap_percent=0.0, raw_words=0, clean_words=len(clean))

    fillers = _filler_words(raw_text, starts, unclear)
    parts: list[Part] = []
    last: tuple[str, int | None] | None = None

    def add(kind: str, said_text: str, meant_text: str, filler: int | None = None) -> None:
        nonlocal last
        if last == (kind, filler):
            parts[-1].said += said_text
            parts[-1].meant += meant_text
        else:
            parts.append(Part(kind, said_text, meant_text))
            last = (kind, filler)

    kept = 0
    for op, i1, i2, j1, j2 in SequenceMatcher(a=raw, b=clean, autojunk=False).get_opcodes():
        if op == "equal":
            kept += i2 - i1
            for i, j in zip(range(i1, i2), range(j1, j2)):
                same = said[i].split() == meant[j].split()
                kind = "filler" if i in fillers else "same" if same else "punctuation"
                add(kind, said[i], meant[j], fillers.get(i))
            continue
        new = "".join(meant[j1:j2])
        kind = "changed" if new else "removed"
        for i in range(i1, i2):
            if i in fillers:
                add("filler", said[i], "", fillers[i])
                if not new:
                    kind = "removed"   # the new words went to the run before this filler
            else:
                add(kind, said[i], new)
                new = ""   # the new words belong to the first changed word
        if new:
            add("added", "", new)

    return SaidVsMeant(
        gap_percent=round(100 * (1 - kept / len(raw)), 1),
        raw_words=len(raw),
        clean_words=len(clean),
        parts=parts,
    )
