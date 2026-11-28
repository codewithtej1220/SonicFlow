"""
Voice setup parsing: one spoken or dictated sentence -> practice settings.

  "I have a seminar on solar energy on Friday, five minutes"
  "Friday ko mera seminar hai, solar energy pe, five minutes"

Rule-based so it works with no API keys. Handles English and common Hindi
(romanised) words for numbers, days and goals.
"""
import re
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

_NUM = "|".join(sorted(_NUMBER_WORDS, key=len, reverse=True))
_MINUTES_RE = re.compile(rf"\b(\d{{1,2}}|{_NUM})\s*(?:-\s*)?(?:min|mins|minute|minutes|minat)\b")
_TOPIC_RES = [
    re.compile(r"\b(?:on|about|regarding)\s+(?!monday|tuesday|wednesday|thursday|friday|saturday|sunday|today|tomorrow)([a-z][a-z0-9 '&-]{1,60}?)(?=\s*(?:,|\.|$|\bon\b|\bfor\b|\bby\b|\bnext\b|\bthis\b|\d))"),
    re.compile(r"\b(?:topic is|topic:)\s+([a-z][a-z0-9 '&-]{1,60}?)(?=\s*(?:,|\.|$))"),
    re.compile(r"([a-z][a-z0-9 '&-]{1,40}?)\s+(?:pe|par|ke baare mein|ke bare mein)\b"),
]
_TOPIC_STOPWORDS = {"seminar", "presentation", "interview", "mera", "meri", "hai", "ko", "the", "a", "my"}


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


def _find_topic(text: str) -> str | None:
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
    t = " ".join(text.lower().split())
    result = SetupResult()

    for goal, scenario, words in _GOALS:
        if any(re.search(rf"\b{re.escape(w)}\b", t) for w in words):
            result.goal, result.scenario_type = goal, scenario
            break

    if m := _MINUTES_RE.search(t):
        raw = m.group(1)
        result.minutes = int(raw) if raw.isdigit() else _NUMBER_WORDS[raw]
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
