import json
from datetime import date
from types import SimpleNamespace

import pytest

from app.intelligence.nlp.setup_parser import parse_setup
from app.intelligence.nlp.corrector import correct, correct_with_rules
from app.intelligence.speech.said_vs_meant import compare

SATURDAY = date(2026, 11, 28)


def test_english_setup_sentence():
    r = parse_setup("I have a seminar on solar energy on Friday, five minutes", today=SATURDAY)
    assert r.goal == "seminar"
    assert r.scenario_type == "presentation_practice"
    assert r.topic == "solar energy"
    assert r.minutes == 5
    assert r.date == "2026-12-04"
    assert r.missing == []
    assert r.readback == "Solar Energy, seminar, 5 minutes, Friday. Is that right?"


def test_hinglish_setup_sentence():
    r = parse_setup("Friday ko mera seminar hai, solar energy pe, paanch minute", today=SATURDAY)
    assert (r.goal, r.topic, r.minutes, r.date) == ("seminar", "solar energy", 5, "2026-12-04")


def test_interview_tomorrow_with_digits():
    r = parse_setup("Interview tomorrow about my final year project, 3 minutes", today=SATURDAY)
    assert r.goal == "interview"
    assert r.scenario_type == "interview_simulation"
    assert r.date == "2026-11-29"
    assert r.minutes == 3
    assert r.topic == "final year project"  # "my" is dropped as a filler word


def test_youtube_defaults_to_one_minute():
    r = parse_setup("YouTube intro about street food", today=SATURDAY)
    assert (r.goal, r.minutes, r.topic) == ("youtube", 1, "street food")


def test_missing_fields_are_asked_for():
    r = parse_setup("I have a seminar on Monday", today=SATURDAY)
    assert r.missing == ["topic", "minutes"]
    assert r.readback.endswith("What's the topic? How many minutes?")


MONDAY = date(2026, 11, 30)


@pytest.mark.parametrize("text, goal, topic, minutes, day", [
    ("शुक्रवार को मेरा सेमिनार है, सोलर एनर्जी पर, पांच मिनट", "seminar", "सोलर एनर्जी", 5, "2026-12-04"),
    ("कल मेरा इंटरव्यू है, दस मिनट।", "interview", None, 10, "2026-12-01"),
    ("मुझे सोलर एनर्जी के बारे में ५ मिनट का प्रेज़ेंटेशन देना है", "seminar", "सोलर एनर्जी", 5, None),
    ("I have a presentation on next Friday about machine learning for 10 minutes", "seminar", "machine learning", 10, "2026-12-04"),
    ("Seminar on 5G networks tomorrow, 7 minutes", "seminar", "5g networks", 7, "2026-12-01"),
    ("Presentation about web3 security on Tuesday, 5 minutes", "seminar", "web3 security", 5, "2026-12-01"),
    ("Seminar on the 5th about climate change", "seminar", "climate change", None, None),
    ("Seminar on solar energy five minutes", "seminar", "solar energy", 5, None),
    ("Seminar on solar energy, 0 minutes", "seminar", "solar energy", None, None),
])
def test_hindi_script_dates_and_tricky_topics(text, goal, topic, minutes, day):
    r = parse_setup(text, today=MONDAY)
    assert (r.goal, r.topic, r.minutes, r.date) == (goal, topic, minutes, day)


def test_nothing_recognised():
    r = parse_setup("hmm", today=SATURDAY)
    assert r.missing == ["goal", "topic", "minutes"]
    assert r.readback.startswith("Sorry")


def test_said_vs_meant_counts_dropped_fillers():
    raw = "So basically the the cells um absorb sunlight"
    clean = "The cells absorb sunlight."
    r = compare(raw, clean)
    assert r.raw_words == 8 and r.clean_words == 4
    assert r.gap_percent == 50.0
    assert [(p.kind, p.said) for p in r.parts if not p.meant] == [
        ("filler", "So "), ("filler", "basically "), ("removed", "the "), ("filler", "um ")]


def test_said_vs_meant_identical_and_empty():
    assert compare("Hello everyone", "Hello everyone.").gap_percent == 0.0
    assert compare("", "anything").gap_percent == 0.0


def test_said_vs_meant_marks_every_kind_of_change():
    raw = "a car for wheels and, uh, ...a steering thing. but it’s fast"
    clean = "A car has four wheels and a steering. But it's really fast."
    r = compare(raw, clean)
    assert "".join(p.said for p in r.parts) == raw and "".join(p.meant for p in r.parts) == clean
    marked = {(p.kind, p.said.strip(), p.meant.strip()) for p in r.parts if p.kind != "same"}
    assert {("changed", "for", "has four"), ("filler", "uh, ...", ""), ("removed", "thing.", ""),
            ("added", "", "really"), ("punctuation", "a", "A")} <= marked
    # Fillers stay marked when they are left in, and capitals and punctuation never count.
    kept = compare("Um, hello", "um hello.")
    assert kept.gap_percent == 0.0 and [p.kind for p in kept.parts] == ["filler", "punctuation"]


def test_each_filler_is_counted_once_and_unclear_words_never_are():
    def fillers(raw, clean, unclear=frozenset()):
        return [p.said.strip() for p in compare(raw, clean, unclear).parts if p.kind == "filler"]

    raw = "um, uh, you know, basically solar"
    assert fillers(raw, "Solar") == ["um,", "uh,", "you know,", "basically"]
    assert fillers(raw, raw) == ["um,", "uh,", "you know,", "basically"]   # left in: still said
    # Words 0 ("um") and 4 ("basically") were unclear: a quiet "um" is still a filler.
    assert fillers(raw, "Solar", {0, 4}) == ["um,", "uh,", "you know,"]


def test_words_after_a_filler_are_removed_not_changed():
    parts = compare("we saw um dogs outside", "we bought outside").parts
    assert [(p.kind, p.said.strip(), p.meant.strip()) for p in parts if p.kind != "same"] == [
        ("changed", "saw", "bought"), ("filler", "um", ""), ("removed", "dogs", "")]


@pytest.mark.parametrize("said, meant", [
    ("gets you there and, uh, ...a wheel. but slow, you know cars are fun",
     "Gets you there and a wheel. But slow, cars are fun."),
    ("I, I think the um the car is fast", "I think the car is fast."),
    ("I want to, I want to go home", "I want to go home."),
    ("It is probably a apple or an bike", "It is probably an apple or a bike."),   # "probably" is meaning, not filler
    ("Great! um, thanks. Um.", "Great! Thanks."),
    ("मतलब, मैं जाता हूं", "मैं जाता हूं।"),
    ("um, uh.", ""),
])
def test_rules_correct_speech(said, meant):
    assert correct_with_rules(said) == meant


@pytest.mark.parametrize("text", [
    "I don't know what to say about it.",
    "I will let you know tomorrow.",
    "I use .NET at 5 p.m. on weekdays, e.g. for apps.",
    "Call 98 76 98 76 now.",
    "It was very very good... and a one-time thing.",
    "iPhone sales grew.",
])
def test_rules_leave_correct_speech_alone(text):
    assert correct_with_rules(text) == text


def test_like_after_um_keeps_the_verb():
    assert correct_with_rules("I, um, like solar energy.") == "I like solar energy."
    assert correct_with_rules("It was, um, like, hard.") == "It was hard."


def test_correct_uses_ai_with_a_key_and_rules_when_it_fails(monkeypatch):
    import openai

    from app.config import settings

    def fake_openai(content):
        def create(**_):
            if content is None:
                raise RuntimeError("offline")
            return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=content))])
        return lambda **_: SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))

    monkeypatch.setattr(settings, "OPENAI_API_KEY", "test")
    monkeypatch.setattr(openai, "OpenAI", fake_openai(json.dumps({"text": " It has four wheels. "})))
    assert correct("um it has for wheels") == ("It has four wheels.", "ai")
    for bad in (None, "{}", "not json", '{"text": ""}'):
        monkeypatch.setattr(openai, "OpenAI", fake_openai(bad))
        assert correct("um it has for wheels") == ("It has for wheels.", "rules")
