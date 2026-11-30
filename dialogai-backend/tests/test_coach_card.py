"""One fix, structure and badges, built from insight JSON (no model, DB or network)."""
from app.intelligence.nlp.coach_card import badges, one_fix, structure


def _data(fpm=1.0, wpm=140.0, eye=None, agenda=90.0, bridges=None, rewrites=None, keywords=None):
    data = {
        "scenario": {"wpm_range": [120, 160]},
        "speech": {"total_words": 300, "fillers_per_minute": fpm, "words_per_minute": wpm,
                   "filler_tolerance_per_min": 3.0, "filler_breakdown": {"like": 7, "um": 2},
                   "bridges": bridges or []},
        "rubric": [{"id": "agenda", "score": agenda}, {"id": "conclusion", "score": 25.0}],
        "rewrites": rewrites or [],
        "keywords": keywords or [],
    }
    if eye is not None:
        data["body"] = {"eye_contact_rate": eye}
    return data


def test_biggest_issue_wins():
    fix = one_fix(_data(fpm=9.0, wpm=170, rewrites=[{"improved": "Solar panels save money."}]))
    assert fix["issue"] == "fillers"                       # 9/3 is further off than 170/160
    assert fix["fix_text"] == 'Cut your fillers: you said "like" 7 times. Pause for a beat instead.'
    assert fix["try_sentence"] == "Solar panels save money."
    assert one_fix(_data(wpm=190))["issue"] == "fast"
    assert one_fix(_data(eye=0.3))["issue"] == "eye_contact"


def test_agenda_fix_uses_keywords_and_hindi_text():
    fix = one_fix(_data(agenda=25.0, keywords=["cost", "efficiency", "storage"]), lang="hi")
    assert fix["issue"] == "agenda" and fix["language"] == "hi"
    assert fix["fix_text"].startswith("शुरुआत में")
    assert fix["try_sentence"] == "Today I'll cover three points: cost, efficiency and storage."


def test_bridge_fix_and_clean_run():
    bridge = {"original": "Ye bahut sasta hai.", "english": "This is very cheap."}
    assert one_fix(_data(bridges=[bridge]))["try_sentence"] == "This is very cheap."
    clean = one_fix(_data())
    assert clean["issue"] == "none" and clean["try_sentence"] is None


def test_structure():
    assert structure(_data()) == {"points_up_front": True, "summary": False}
    assert structure({"rubric": []}) == {"points_up_front": None, "summary": None}


def test_badges():
    assert badges(_data(fpm=2.0, wpm=140, eye=0.8)) == ["filler_fighter", "steady_pace", "eye_contact_ace"]
    assert badges(_data(fpm=5.0, wpm=170, eye=0.5)) == []
    assert "comeback" in badges(_data(fpm=4.0), previous=_data(fpm=8.0))
    assert "comeback" not in badges(_data(fpm=7.0), previous=_data(fpm=8.0))


def test_counts_read_naturally():
    once = one_fix(_data(bridges=[{"original": "Ye sasta hai.", "english": None}]))
    assert once["fix_text"] == "You switched to Hindi once. Practise those lines in English."
