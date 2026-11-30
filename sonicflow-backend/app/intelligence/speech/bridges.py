"""
Bridge detection: find the sentences where the speaker slipped into Hindi
or Hinglish, so they count in the scores and progress, and the coach can show
an English version to practise.

Detection is keyless and always works on the original words. A sentence is a
slip when it has any Devanagari, one word that is clearly Hindi ("bahut"), or
two that could also be names or English ("ki", "tha").
English versions come from the optional LLM and never replace the original.
Without a key each bridge still carries word hints ("bahut" -> "very") and
english=None.
"""
import json
import logging
import re

from app.config import settings
from app.intelligence.types import Bridge

log = logging.getLogger(__name__)

_DEVANAGARI = re.compile(r"[ऀ-ॿ]")
_LATIN = re.compile(r"[A-Za-z]")
_SENTENCE_END = re.compile(r"[.!?।]$")
_WORD = re.compile(r"[a-z']+")

# Romanised Hindi words. Value is a short English hint for the learner
# ("" when there is no neat one-word gloss).
# One of these alone is a slip: they aren't English words or common names.
_CLEAR: dict[str, str] = {
    "hai": "is", "hain": "are", "hoon": "am", "nahi": "not", "nahin": "not", "nhi": "not",
    "kaise": "how", "kyun": "why", "kyunki": "because", "kyuki": "because", "kahan": "where",
    "kitna": "how much", "kitne": "how many", "lekin": "but", "mujhe": "I / me", "tumhe": "you",
    "hamara": "our", "humara": "our", "hamare": "our", "humare": "our", "apna": "own", "apne": "own",
    "apni": "own", "unka": "their", "unke": "their", "unki": "their",
    "karna": "to do", "karte": "do", "karta": "does", "karti": "does", "karenge": "will do",
    "karke": "by doing", "bolna": "to speak", "bolte": "speak", "batana": "to tell", "samajh": "understand",
    "accha": "good", "achha": "good", "acha": "good", "acchi": "good", "theek": "fine",
    "bahut": "very", "bohot": "very", "bahot": "very", "sabse": "most", "kuch": "some", "thoda": "a little",
    "zyada": "more", "isliye": "so", "chahiye": "should", "sirf": "only", "hota": "is", "hoti": "is",
    "hote": "are", "hoga": "will be", "hogi": "will be", "sakte": "can", "sakta": "can", "sakti": "can",
    "yahan": "here", "wahan": "there", "kabhi": "ever", "bilkul": "completely", "zaroor": "definitely",
    "shayad": "maybe", "saath": "with", "pehle": "before", "dekho": "look", "cheez": "thing",
}
# These need a second Hindi word in the same sentence. "matlab" is here too: it is
# counted as a filler, and MATLAB is also software.
_WEAK: dict[str, str] = {
    "tha": "was", "thi": "was", "kya": "what", "matlab": "I mean", "toh": "so", "bhi": "also",
    "aur": "and", "mera": "my", "meri": "my", "mere": "my", "yeh": "this", "ye": "this",
    "woh": "that", "wo": "that", "raha": "", "rahi": "", "rahe": "", "abhi": "now", "phir": "then",
    "waise": "anyway", "ke": "of", "ki": "of", "ka": "of", "se": "from", "ko": "to", "mein": "in",
    "jaise": "like", "wala": "", "wali": "", "gaya": "went", "agar": "if", "jab": "when",
    "pata": "know", "iska": "its", "uska": "its", "naam": "name",
}
HINGLISH: dict[str, str] = {**_CLEAR, **_WEAK}


def _scan(text: str) -> list[tuple[int, list[str], list[int]]]:
    """Each slip as (position of its first word, its words, positions of its Hindi words) in text.split()."""
    words = text.split()
    slips = []
    start = 0
    for i, word in enumerate(words):
        if i < len(words) - 1 and not _SENTENCE_END.search(word):
            continue
        hindi, clear = [], False
        for k in range(start, i + 1):
            latin = _WORD.findall(words[k].lower())
            if _DEVANAGARI.search(words[k]) or any(w in _CLEAR for w in latin):
                clear = True
                hindi.append(k)
            elif any(w in _WEAK for w in latin):
                hindi.append(k)
        if clear or len(hindi) >= 2:
            slips.append((start, words[start:i + 1], hindi))
        start = i + 1
    return slips


def hindi_word_positions(text: str) -> set[int]:
    """Positions in text.split() of the Hindi words, in the sentences that count as slips."""
    return {k for _, _, hindi in _scan(text) for k in hindi}


def find_bridges(text: str, word_times: dict[int, float] | None = None) -> list[Bridge]:
    out: list[Bridge] = []
    for start, words, hindi in _scan(text):
        sentence = " ".join(words)
        hits = [w for w in _WORD.findall(sentence.lower()) if w in HINGLISH]
        out.append(Bridge(
            original=sentence,
            kind="mixed" if _LATIN.search(sentence) else "hindi",
            hints={w: HINGLISH[w] for w in dict.fromkeys(hits) if HINGLISH[w]},
            hindi_words=len(hindi),
            timestamp=(word_times or {}).get(start, 0.0),
        ))
    return out


async def translate_bridges(bridges: list[Bridge]) -> list[Bridge]:
    """Fill in `english` with the optional LLM. No key or a failed call leaves english=None."""
    if not bridges or not settings.OPENAI_API_KEY:
        return bridges
    from openai import AsyncOpenAI

    client = AsyncOpenAI(api_key=settings.OPENAI_API_KEY)
    try:
        response = await client.chat.completions.create(
            model=settings.OPENAI_MODEL,
            temperature=0.2,
            max_tokens=800,
            response_format={"type": "json_object"},
            messages=[
                {"role": "system", "content": (
                    "You help Indian students practise speaking English. For each sentence, which mixes "
                    "Hindi and English, give one natural, simple spoken-English version with the same meaning. "
                    'Reply as JSON: {"english": ["...", ...]} in the same order.'
                )},
                {"role": "user", "content": json.dumps([b.original for b in bridges[:20]], ensure_ascii=False)},
            ],
        )
        english = json.loads(response.choices[0].message.content or "{}").get("english", [])
        for b, e in zip(bridges, english):
            if isinstance(e, str) and e.strip():
                b.english = e.strip()
    except Exception as e:  # noqa: BLE001
        log.warning("Bridge translation failed (%s); keeping hints only.", e)
    return bridges
