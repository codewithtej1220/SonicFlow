"""
Voice setup parsing: one spoken or dictated sentence -> practice settings.

  "I have a seminar on solar energy on Friday, five minutes"
  "Friday ko mera seminar hai, solar energy pe, five minutes"

Rule-based so it works with no API keys. Handles English and common Hindi
words for numbers, days and goals, in English letters or Devanagari.
"""
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import date, timedelta

_NUMBER_WORDS = {
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8,
    "nine": 9, "ten": 10, "twelve": 12, "fifteen": 15, "twenty": 20, "thirty": 30,
    "ek": 1, "do": 2, "teen": 3, "char": 4, "chaar": 4, "paanch": 5, "panch": 5, "chhe": 6,
    "saat": 7, "aath": 8, "nau": 9, "das": 10, "pandrah": 15, "bees": 20,
}
_WEEKDAYS = {
    "monday": 0, "tuesday": 1, "wednesday": 2, "thursday": 3, "friday": 4, "saturday": 5, "sunday": 6,
    "somvar": 0, "mangalvar": 1, "budhvar": 2, "guruvar": 3, "shukravar": 4, "shanivar": 5, "ravivar": 6,
}
# Checked in order; the first goal whose word appears wins.
_GOALS = [
    ("interview", "interview_simulation", ("interview",)),
    ("youtube", "public_speaking", ("youtube", "vlog", "video intro", "intro video", "reel")),
    ("seminar", "presentation_practice", ("seminar", "presentation", "viva", "project review", "talk", "pitch")),
]
_GOAL_LABELS = {"interview": "interview", "youtube": "YouTube video", "seminar": "seminar"}

# What browser dictation writes for Hindi speech -> the words the rules below look for.
_DEVANAGARI = {
    "एक": "ek", "दो": "do", "तीन": "teen", "चार": "chaar", "पांच": "paanch", "पाँच": "paanch",
    "छह": "chhe", "छः": "chhe", "छे": "chhe", "सात": "saat", "आठ": "aath", "नौ": "nau", "दस": "das",
    "पंद्रह": "pandrah", "पन्द्रह": "pandrah", "बीस": "bees", "मिनट": "minute", "मिनिट": "minute",
    "सोमवार": "monday", "मंगलवार": "tuesday", "बुधवार": "wednesday", "गुरुवार": "thursday", "गुरूवार": "thursday",
    "शुक्रवार": "friday", "शनिवार": "saturday", "रविवार": "sunday", "इतवार": "sunday",
    "आज": "aaj", "कल": "kal", "परसों": "parso", "परसो": "parso",
    "सेमिनार": "seminar", "सेमीनार": "seminar", "प्रेजेंटेशन": "presentation", "प्रेज़ेंटेशन": "presentation",
    "प्रेजेन्टेशन": "presentation", "इंटरव्यू": "interview", "इन्टरव्यू": "interview", "साक्षात्कार": "interview",
    "यूट्यूब": "youtube", "वाइवा": "viva", "टॉक": "talk", "भाषण": "talk",
    "पर": "par", "पे": "pe", "के": "ke", "बारे": "baare", "में": "mein", "को": "ko", "का": "ka", "की": "ki",
    "मेरा": "mera", "मेरी": "meri", "मुझे": "mujhe", "मैं": "main", "है": "hai",
}
_DEVANAGARI = {unicodedata.normalize("NFC", k): v for k, v in _DEVANAGARI.items()}

_NUM = "|".join(sorted(_NUMBER_WORDS, key=len, reverse=True))
_MINUTES_RE = re.compile(rf"\b(\d{{1,2}}|{_NUM})\s*(?:-\s*)?(?:min|mins|minute|minutes|minat)\b")
_DAY = "monday|tuesday|wednesday|thursday|friday|saturday|sunday|today|tomorrow"
_CHARS = "a-z0-9\u0900-\u0963"
_TOPIC = rf"([{_CHARS}][{_CHARS} '&-]{{1,60}}?)"
_TOPIC_RES = [
    # Not "on next Friday", "on the 5th" or "on 5 December", but "on 5G networks" is a topic.
    re.compile(rf"\b(?:on|about|regarding)\s+(?!(?:(?:next|this|coming|the)\s+)*(?:{_DAY}|\d+(?:st|nd|rd|th)?)\b)"
               rf"{_TOPIC}(?=\s*(?:,|\.|$|\b(?:on|for|by|next|this|{_DAY}|kal|aaj)\b)|\s+\d)"),
    re.compile(rf"\b(?:topic is|topic:)\s+{_TOPIC}(?=\s*(?:,|\.|$))"),
    re.compile(rf"{_TOPIC}\s+(?:pe|par|ke baare mein|ke bare mein)\b"),
]
_TOPIC_STOPWORDS = {"seminar", "presentation", "interview", "mera", "meri", "mujhe", "main", "hai", "ko", "the", "a", "my",
                    "kal", "aaj", "parso", *_WEEKDAYS}


@dataclass
class SetupResult:
    goal: str | None = None            # "seminar" | "interview" | "youtube"
    scenario_type: str | None = None   # backend scenario key
    topic: str | None = None
    minutes: int | None = None
    date: str | None = None            # ISO date
    missing: list[str] = field(default_factory=list)
    readback: str = ""


def _find_date(text: str, today: date) -> date | None:
    if re.search(r"\b(day after tomorrow|parso|parson)\b", text):
        return today + timedelta(days=2)
    if re.search(r"\b(tomorrow|kal)\b", text):  # "kal" means tomorrow when planning ahead
        return today + timedelta(days=1)
    if re.search(r"\b(today|aaj)\b", text):
        return today
    for word, weekday in _WEEKDAYS.items():
        if re.search(rf"\b{word}\b", text):
            ahead = (weekday - today.weekday()) % 7
            return today + timedelta(days=ahead or 7)  # "Friday" said on a Friday means next week
    return None


def _to_latin(text: str) -> str:
    """Swap the Hindi words the rules know. Anything else, such as the topic, stays in Hindi."""
    text = unicodedata.normalize("NFC", text).replace("।", ".")
    text = re.sub("[०-९]", lambda m: str(int(m[0])), text)
    return re.sub("[\u0900-\u0963]+", lambda m: _DEVANAGARI.get(m[0], m[0]), text)


def _find_topic(text: str) -> str | None:
    text = _MINUTES_RE.sub(",", text)   # "solar energy five minutes" is about solar energy
    for pattern in _TOPIC_RES:
        m = pattern.search(text)
        if not m:
            continue
        words = [w for w in m.group(1).split() if w not in _TOPIC_STOPWORDS]
        if words:
            return " ".join(words)
    return None


def parse_setup(text: str, today: date | None = None) -> SetupResult:
    today = today or date.today()
    t = " ".join(_to_latin(text.lower()).split())
    result = SetupResult()

    for goal, scenario, words in _GOALS:
        if any(re.search(rf"\b{re.escape(w)}\b", t) for w in words):
            result.goal, result.scenario_type = goal, scenario
            break

    if m := _MINUTES_RE.search(t):
        raw = m.group(1)
        result.minutes = (int(raw) if raw.isdigit() else _NUMBER_WORDS[raw]) or None   # 0 minutes isn't a length
    if result.minutes is None and result.goal == "youtube":
        result.minutes = 1  # YouTube intros are short by default

    when = _find_date(t, today)
    result.date = when.isoformat() if when else None
    result.topic = _find_topic(t)

    result.missing = [k for k in ("goal", "topic", "minutes") if getattr(result, k) is None]
    result.readback = build_readback(result, today)
    return result


def build_readback(r: SetupResult, today: date) -> str:
    parts = []
    if r.topic:
        parts.append(r.topic.title() if len(r.topic) < 40 else r.topic)
    if r.goal:
        parts.append(_GOAL_LABELS[r.goal])
    if r.minutes:
        parts.append(f"{r.minutes} minute{'s' if r.minutes != 1 else ''}")
    if r.date:
        d = date.fromisoformat(r.date)
        parts.append("today" if d == today else "tomorrow" if d == today + timedelta(days=1) else d.strftime("%A"))
    if not parts:
        return "Sorry, I didn't catch that. What are you preparing for, and how long is it?"
    question = {"topic": "What's the topic?", "minutes": "How many minutes?", "goal": "Is it a seminar, an interview or a YouTube video?"}
    follow_up = " ".join(question[k] for k in r.missing)
    return f"{', '.join(parts)}. " + (follow_up if follow_up else "Is that right?")
