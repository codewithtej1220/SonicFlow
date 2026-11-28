"""
Said vs meant: compare what the speaker said (raw Whisper transcript, every
filler kept) with what they meant (the clean text Wispr Flow typed).

The gap is the share of spoken words that didn't survive into the clean
version: fillers, repeats, false starts. Watching it shrink across attempts
is the progress signal.
"""
import re
from dataclasses import dataclass, field
from difflib import SequenceMatcher

_WORD_RE = re.compile(r"[a-z0-9ऀ-ॿ']+")


@dataclass
class Change:
    raw: str     # what was said ("" when Wispr Flow added words)
    clean: str   # what was meant ("" when words were dropped)


@dataclass
class SaidVsMeant:
    gap_percent: float
    raw_words: int
    clean_words: int
    changes: list[Change] = field(default_factory=list)


def tokens(text: str) -> list[str]:
    return _WORD_RE.findall(text.lower())


def compare(raw_text: str, clean_text: str) -> SaidVsMeant:
    raw, clean = tokens(raw_text), tokens(clean_text)
    if not raw:
        return SaidVsMeant(gap_percent=0.0, raw_words=0, clean_words=len(clean))

    matcher = SequenceMatcher(a=raw, b=clean, autojunk=False)
    kept = sum(block.size for block in matcher.get_matching_blocks())
    changes = [
        Change(raw=" ".join(raw[i1:i2]), clean=" ".join(clean[j1:j2]))
        for op, i1, i2, j1, j2 in matcher.get_opcodes()
        if op != "equal"
    ]
    return SaidVsMeant(
        gap_percent=round(100 * (1 - kept / len(raw)), 1),
        raw_words=len(raw),
        clean_words=len(clean),
        changes=changes,
    )
