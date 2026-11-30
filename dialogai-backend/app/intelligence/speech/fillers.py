"""
Context-aware disfluency detection.

A plain regex over "like|right|actually|so" flags far too much: "I'd like to",
"the right answer", "it's so good" are not fillers. This module walks the
transcript token-by-token and uses punctuation (Whisper emits commas and
sentence breaks) plus the neighbouring words to decide whether each candidate
is being used as a filler.

Every hit is tagged with a kind:
  vocal      um, uh, er, hmm                 — always fillers
  verbal     like, you know, I mean, basically — fillers only in filler position
  vague      and stuff, or something          — trailing vagueness
  hedge      I guess, maybe, kind of          — softeners (not counted as fillers)
  repetition "I I", "the the"                 — stutter repeats

Indian English and Hinglish fillers are verbal: "matlab", "what to say",
"kya bolun" and a trailing "na" / "no?" tag.

Pure functions, no I/O, fully unit-testable.
"""
import re
from dataclasses import dataclass

from app.intelligence.types import FillerOccurrence

_VOCAL_RE = re.compile(r"^(u+m+|u+h+m*|e+r+m+|er|a+h+|h+m+|m+h+m+|mm+)$")

# Words that, when they come right before "like", make it a real verb/preposition.
_LIKE_REAL_PREV = {
    "i", "you", "we", "they", "he", "she", "would", "do", "does", "did", "don't",
    "doesn't", "didn't", "really", "also", "to", "not", "looks", "look", "looked",
    "looking", "sounds", "sound", "sounded", "seems", "seem", "seemed", "feel",
    "feels", "felt", "something", "anything", "nothing", "things", "more", "less",
    "much", "just", "exactly", "people", "i'd", "you'd", "we'd", "they'd", "would've",
    "most", "least", "taste", "tastes", "smell", "smells", "act", "acts", "acted",
}
_BE_VERBS = {"was", "is", "were", "am", "are", "be", "been", "it's", "i'm", "he's",
             "she's", "that's", "they're", "we're", "you're"}
_PRONOUNS = {"i", "you", "he", "she", "we", "they", "it", "this", "that", "oh", "no", "yes", "what"}

# "you know" is a real verb phrase when followed by an object.
_YOU_KNOW_OBJECTS = {
    "what", "how", "that", "where", "when", "why", "who", "whom", "whether", "if",
    "about", "him", "her", "them", "it", "this", "these", "those", "the", "a", "an",
    "my", "your", "his", "their", "our", "someone", "somebody", "anything",
    "something", "everything", "nothing", "me", "us", "each", "which",
}
_YOU_KNOW_REAL_PREV = {"do", "did", "don't", "didn't", "if", "as", "would", "you'd", "will", "to", "let"}

# "kind of" / "sort of" are nouns after a determiner: "what kind of tool".
_KIND_DETERMINERS = {
    "what", "this", "that", "these", "those", "a", "an", "the", "any", "every",
    "some", "which", "one", "same", "different", "new", "other", "right", "wrong",
    "my", "your", "our", "their", "his", "her", "its", "that's", "what's", "all",
}

_CLAUSE_STARTERS = {"and", "but", "so", "well", "um", "uh", "like", "yeah", "okay", "ok", "oh"}

# Discourse adverbs that are fillers only in clause-initial / comma-isolated position.
_POSITIONAL_FILLERS = {"actually", "honestly", "obviously", "seriously", "essentially", "anyway", "anyways", "well"}
_ALWAYS_VERBAL = {"basically", "literally"}

_ALLOWED_REPEATS = {"that", "had", "very", "really", "so", "no", "bye", "ha", "haha", "yeah", "is", "do", "go"}

# (phrase tokens, kind, needs clause end)
_VAGUE_PHRASES: list[tuple[tuple[str, ...], bool]] = [
    (("and", "stuff", "like", "that"), False),
    (("or", "something", "like", "that"), False),
    (("and", "all", "that"), True),
    (("and", "so", "on"), False),
    (("and", "so", "forth"), False),
    (("et", "cetera"), False),
    (("and", "everything"), True),
    (("or", "whatever"), True),
    (("and", "stuff"), True),
    (("or", "something"), True),
    (("and", "things"), True),
    (("stuff", "like", "that"), True),
]

_HEDGE_PHRASES: list[tuple[str, ...]] = [
    ("i'm", "not", "sure"), ("i", "am", "not", "sure"), ("i", "don't", "know"),
    ("i", "feel", "like"), ("i", "guess"), ("i", "suppose"), ("i", "think"),
    ("maybe",), ("perhaps",), ("probably",), ("possibly",), ("somewhat",),
]

# Indian English / Hinglish filler phrases: fillers wherever they appear.
_INDIAN_PHRASES: list[tuple[str, ...]] = [
    ("what", "to", "say"), ("how", "to", "say"), ("what", "do", "you", "call", "it"),
    ("kya", "bolun"), ("kya", "kahun"), ("kya", "bolte", "hain"), ("kya", "kehte", "hain"),
]
# "I don't know what to say" / "tell me how to say it" use the words for real.
_TO_SAY_REAL_PREV = {"know", "knew", "decide", "learn", "tell", "told", "me", "you", "him", "her", "them", "us", "about", "on"}
_MATLAB = {"matlab", "मतलब"}
# "iska matlab hai" / "matlab kya hai" use matlab as the real word "meaning".
_MATLAB_REAL_PREV = {"iska", "uska", "is", "ka", "kya", "mera", "tumhara", "aapka", "ye", "yeh"}
_MATLAB_REAL_NEXT = {"hai", "kya", "tha", "hota", "nahi"}
_TAG_NA = {"na", "naa", "ना"}

_DISCOURSE_PHRASES: list[tuple[str, ...]] = [
    ("okay", "so"), ("ok", "so"), ("alright", "so"), ("all", "right", "so"),
    ("so", "yeah"), ("yeah", "so"), ("you", "see"),
]


@dataclass
class _Tok:
    raw: str
    core: str
    comma_after: bool
    sentence_end: bool
    question: bool


def _tokenise(text: str) -> list[_Tok]:
    toks: list[_Tok] = []
    for raw in text.split():
        core = raw.lower().strip(".,!?;:\"()[]{}…—–-।")
        core = core.replace("’", "'")
        toks.append(_Tok(
            raw=raw,
            core=core,
            comma_after=raw.rstrip("\"')]").endswith((",", ";", "—", "–", "…", ":")),
            sentence_end=raw.rstrip("\"')]").endswith((".", "!", "?", "।")),
            question=raw.rstrip("\"')]").endswith("?"),
        ))
    return toks


def _clause_start(toks: list[_Tok], i: int) -> bool:
    if i == 0:
        return True
    prev = toks[i - 1]
    return prev.comma_after or prev.sentence_end


def _clause_end(toks: list[_Tok], i: int) -> bool:
    return i == len(toks) - 1 or toks[i].comma_after or toks[i].sentence_end


def _match(toks: list[_Tok], i: int, phrase: tuple[str, ...]) -> bool:
    if i + len(phrase) > len(toks):
        return False
    for k, word in enumerate(phrase):
        if toks[i + k].core != word:
            return False
        # A sentence break inside the phrase means it isn't one phrase.
        if k < len(phrase) - 1 and toks[i + k].sentence_end:
            return False
    return True


def detect_disfluencies(text: str, word_times: dict[int, float] | None = None) -> list[FillerOccurrence]:
    """
    Scan `text` and return every disfluency, tagged by kind.

    Args:
        text:       Full transcript (punctuation preserved — it carries signal).
        word_times: Optional map of word index (in text.split()) -> timestamp.
    """
    toks = _tokenise(text)
    times = word_times or {}
    out: list[FillerOccurrence] = []
    consumed: set[int] = set()

    def add(i: int, length: int, kind: str) -> None:
        phrase = " ".join(t.core for t in toks[i:i + length])
        out.append(FillerOccurrence(word=phrase, position=i, timestamp=times.get(i, 0.0), kind=kind))
        consumed.update(range(i, i + length))

    def is_fillerish(j: int) -> bool:
        return 0 <= j < len(toks) and (j in consumed or bool(_VOCAL_RE.match(toks[j].core)))

    i = 0
    while i < len(toks):
        if i in consumed or not toks[i].core:
            i += 1
            continue
        t = toks[i]
        core = t.core

        # --- vocal fillers ---
        if _VOCAL_RE.match(core):
            add(i, 1, "vocal")
            i += 1
            continue

        # --- repetitions: "I I think", "the the" ---
        if i > 0 and core.isalpha() and core == toks[i - 1].core and core not in _ALLOWED_REPEATS \
                and not toks[i - 1].sentence_end:
            add(i, 1, "repetition")
            i += 1
            continue

        # --- vague trailing phrases ---
        hit = False
        for phrase, needs_end in _VAGUE_PHRASES:
            if _match(toks, i, phrase) and (not needs_end or _clause_end(toks, i + len(phrase) - 1)):
                add(i, len(phrase), "vague")
                i += len(phrase)
                hit = True
                break
        if hit:
            continue

        # --- discourse openers: "okay so", "so yeah" ---
        for phrase in _DISCOURSE_PHRASES:
            if _match(toks, i, phrase) and (_clause_start(toks, i) or _clause_end(toks, i + len(phrase) - 1)):
                add(i, len(phrase), "verbal")
                i += len(phrase)
                hit = True
                break
        if hit:
            continue

        # --- Indian English / Hinglish ---
        for phrase in _INDIAN_PHRASES:
            if _match(toks, i, phrase) and not (
                phrase[1:] == ("to", "say") and not _clause_start(toks, i) and toks[i - 1].core in _TO_SAY_REAL_PREV
            ):
                add(i, len(phrase), "verbal")
                i += len(phrase)
                hit = True
                break
        if hit:
            continue

        if core in _MATLAB:
            prev = toks[i - 1].core if i > 0 else ""
            nxt = toks[i + 1].core if i + 1 < len(toks) else ""
            if prev not in _MATLAB_REAL_PREV and nxt not in _MATLAB_REAL_NEXT:
                add(i, 1, "verbal")
                i += 1
                continue

        # Tag "na" / "no?" closing a clause: "it's useful, na?", "correct, no?"
        if i > 0 and _clause_end(toks, i) and (core in _TAG_NA or (core == "no" and t.question and toks[i - 1].comma_after)):
            add(i, 1, "verbal")
            i += 1
            continue

        # --- you know ---
        if _match(toks, i, ("you", "know")):
            know = toks[i + 1]
            nxt = toks[i + 2].core if i + 2 < len(toks) else ""
            prev = toks[i - 1].core if i > 0 else ""
            punctuated = know.comma_after or know.sentence_end or i + 2 >= len(toks)
            if prev not in _YOU_KNOW_REAL_PREV and (punctuated or nxt not in _YOU_KNOW_OBJECTS):
                add(i, 2, "verbal")
                i += 2
                continue

        # --- I mean ---
        if _match(toks, i, ("i", "mean")):
            nxt = toks[i + 2].core if i + 2 < len(toks) else ""
            prev = toks[i - 1].core if i > 0 else ""
            starts = _clause_start(toks, i) or prev in _CLAUSE_STARTERS or is_fillerish(i - 1)
            if toks[i + 1].comma_after or (starts and nxt not in {"it", "that", "to", "what", "this"}):
                add(i, 2, "verbal")
                i += 2
                continue

        # --- hedges (multi-word first: "I feel like" must beat "like") ---
        for phrase in _HEDGE_PHRASES:
            if _match(toks, i, phrase):
                add(i, len(phrase), "hedge")
                i += len(phrase)
                hit = True
                break
        if hit:
            continue

        if core in {"kind", "sort"} and i + 1 < len(toks) and toks[i + 1].core == "of" and not t.sentence_end:
            prev = toks[i - 1].core if i > 0 else ""
            if prev not in _KIND_DETERMINERS:
                add(i, 2, "hedge")
                i += 2
                continue

        # --- like ---
        if core == "like":
            prev = toks[i - 1].core if i > 0 else ""
            nxt = toks[i + 1].core if i + 1 < len(toks) else ""
            prev_comma = i > 0 and toks[i - 1].comma_after
            is_filler = (
                t.comma_after
                or prev_comma
                or _clause_start(toks, i)
                or is_fillerish(i - 1)
                or prev in _CLAUSE_STARTERS
                or (nxt[:1].isdigit())
                or (prev in _BE_VERBS and (nxt in _PRONOUNS or t.comma_after))
            )
            # "I, um, like cricket": the word before the "um" decides.
            k = i - 1
            while k > 0 and not t.comma_after and _VOCAL_RE.match(toks[k].core) and not toks[k - 1].sentence_end:
                k -= 1
            if is_filler and (i == 0 or toks[k].core not in _LIKE_REAL_PREV):
                add(i, 1, "verbal")
                i += 1
                continue

        # --- always-filler adverbs ---
        if core in _ALWAYS_VERBAL:
            add(i, 1, "verbal")
            i += 1
            continue

        # --- positional discourse adverbs ---
        if core in _POSITIONAL_FILLERS:
            prev_comma = i > 0 and toks[i - 1].comma_after
            if (_clause_start(toks, i) and (t.comma_after or core != "well")) or (prev_comma and t.comma_after):
                add(i, 1, "verbal")
                i += 1
                continue

        # --- so: filler when it opens a clause and is followed by a pause/filler ---
        if core == "so":
            nxt = toks[i + 1].core if i + 1 < len(toks) else ""
            opens = _clause_start(toks, i) or is_fillerish(i - 1)
            if opens and (t.comma_after or _VOCAL_RE.match(nxt or "-") or nxt in {"like", "basically", "anyway"}):
                add(i, 1, "verbal")
                i += 1
                continue

        # --- right: tag question "..., right?" or opener "Right, so" ---
        if core == "right":
            prev_comma = i > 0 and toks[i - 1].comma_after
            if (t.question and prev_comma) or (_clause_start(toks, i) and t.comma_after):
                add(i, 1, "verbal")
                i += 1
                continue

        i += 1

    out.sort(key=lambda o: o.position)
    return out
