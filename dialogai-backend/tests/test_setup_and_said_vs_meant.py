from datetime import date

from app.intelligence.nlp.setup_parser import parse_setup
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
    assert [c.raw for c in r.changes] == ["so basically the", "um"]
    assert all(c.clean == "" for c in r.changes)


def test_said_vs_meant_identical_and_empty():
    assert compare("Hello everyone", "Hello everyone.").gap_percent == 0.0
    assert compare("", "anything").gap_percent == 0.0
