"""
Bridge detection: find the sentences where the speaker slipped into Hindi
or Hinglish, so the coach can show an English version to practise.

Detection is keyless: Devanagari script, or at least two common romanised
Hindi words in one sentence (one word alone, like a name, is not a slip).
English versions come from the optional LLM. Without a key each bridge
still carries word hints ("bahut" -> "very") and english=None.
"""
import json
import logging
import re

from app.config import settings
from app.intelligence.types import Bridge

log = logging.getLogger(__name__)

_DEVANAGARI = re.compile(r"[ऀ-ॿ]")
_LATIN = re.compile(r"[A-Za-z]")
_SENTENCE_SPLIT = re.compile(r"(?<=[.!?।])\s+")
_WORD = re.compile(r"[a-z']+")

# Romanised Hindi words that are not also common English words.
# Value is a short English hint for the learner ("" when there is no neat one-word gloss).
HINGLISH: dict[str, str] = {
    "hai": "is", "hain": "are", "tha": "was", "thi": "was", "nahi": "not", "nahin": "not",
    "kya": "what", "kaise": "how", "kyun": "why", "kyunki": "because", "matlab": "I mean",
    "toh": "so", "bhi": "also", "aur": "and", "lekin": "but", "mera": "my", "meri": "my",
    "mere": "my", "mujhe": "I / me", "hamara": "our", "yeh": "this", "ye": "this",
    "woh": "that", "wo": "that", "karna": "to do", "karte": "do", "karta": "does",
    "karti": "does", "raha": "", "rahi": "", "rahe": "", "accha": "good", "achha": "good",
    "theek": "fine", "bahut": "very", "bohot": "very", "sabse": "most", "kuch": "some",
    "abhi": "now", "phir": "then", "isliye": "so", "waise": "anyway", "ke": "of",
    "ki": "of", "ka": "of", "se": "from", "ko": "to", "mein": "in", "jaise": "like",
    "wala": "", "wali": "", "sakte": "can", "sakta": "can", "chahiye": "should",
    "hota": "is", "hoti": "is", "hote": "are", "gaya": "went", "agar": "if", "jab": "when",
    "sirf": "only", "samajh": "understand", "pata": "know", "iska": "its", "uska": "its", "naam": "name",
}


def find_bridges(text: str) -> list[Bridge]:
    out: list[Bridge] = []
    for sentence in _SENTENCE_SPLIT.split(text.strip()):
        sentence = sentence.strip()
        if not sentence:
            continue
        hits = [w for w in _WORD.findall(sentence.lower()) if w in HINGLISH]
        has_devanagari = bool(_DEVANAGARI.search(sentence))
        if not has_devanagari and len(hits) < 2:
            continue
        kind = "mixed" if _LATIN.search(sentence) else "hindi"
        hints = {w: HINGLISH[w] for w in dict.fromkeys(hits) if HINGLISH[w]}
        out.append(Bridge(original=sentence, kind=kind, hints=hints))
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
