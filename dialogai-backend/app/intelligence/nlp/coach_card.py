"""
The feedback card: one fix, a sentence to try, structure checks and badges.

Built from an analysed session's insight JSON (pipeline.build_insights), so
it needs no API key and no re-analysis. Coaching text comes in English or
Hindi; Hindi is in Devanagari so the browser can read it aloud with hi-IN.
"""
FILLER_FIGHTER_MAX_PER_MIN = 3.0
STEADY_PACE_WPM = (120.0, 160.0)
EYE_CONTACT_ACE = 0.7
EYE_CONTACT_FIX_BELOW = 0.6
COMEBACK_RATIO = 0.7   # fillers/min at or below 70% of the previous attempt

_TEXT: dict[str, dict[str, str]] = {
    "fillers": {
        "en": "Cut your fillers: you said \"{top}\" {times}. Pause for a beat instead.",
        "hi": "फ़िलर कम करें: आपने \"{top}\" {n} बार कहा। उसकी जगह एक पल रुकें।",
    },
    "fast": {
        "en": "Slow down: you spoke at {wpm} words a minute. Aim for {lo}-{hi} and pause after each point.",
        "hi": "धीरे बोलें: आप {wpm} शब्द प्रति मिनट बोले। {lo}-{hi} रखें और हर पॉइंट के बाद रुकें।",
    },
    "slow": {
        "en": "Pick up the pace: you spoke at {wpm} words a minute. Aim for {lo}-{hi}.",
        "hi": "थोड़ा तेज़ बोलें: आप {wpm} शब्द प्रति मिनट बोले। {lo}-{hi} रखें।",
    },
    "agenda": {
        "en": "Say your points up front: start with \"Today I'll cover three things\".",
        "hi": "शुरुआत में ही अपने पॉइंट बताएं: \"आज हम तीन बातें देखेंगे\" से शुरू करें।",
    },
    "bridges": {
        "en": "You switched to Hindi {times}. Practise those lines in English.",
        "hi": "आपने {n} बार हिंदी बोली। उन लाइनों को अंग्रेज़ी में दोहराएं।",
    },
    "eye_contact": {
        "en": "Look at the camera more: eye contact was {pct}%. Aim for 70%.",
        "hi": "कैमरे की तरफ़ ज़्यादा देखें: आई कॉन्टैक्ट {pct}% था। 70% रखें।",
    },
    "none": {
        "en": "Great run. Keep it up and try a harder topic next time.",
        "hi": "बहुत बढ़िया। ऐसे ही करते रहें और अगली बार कठिन टॉपिक लें।",
    },
}

# In Hindi mode Quill says what to repeat in Hindi; the English lines stay out of its tip.
_TRY_HI: dict[str, str] = {
    "fillers": "वही बात फिर से बोलें। जहां फ़िलर आए, वहां एक पल चुप रहें।",
    "fast": "अपना पहला वाक्य फिर से, आराम से बोलें।",
    "slow": "अपना पहला वाक्य फिर से, थोड़ी तेज़ी से बोलें।",
    "agenda": "अपनी शुरुआत फिर से बोलें और तीनों पॉइंट पहले ही बता दें।",
    "bridges": "जिन लाइनों में हिंदी आई, उन्हें अंग्रेज़ी में दोहराएं।",
    "eye_contact": "अपना पहला वाक्य कैमरे की तरफ़ देखकर फिर से बोलें।",
}


def _times(n: int) -> str:
    return "once" if n == 1 else "twice" if n == 2 else f"{n} times"


def _rubric_score(data: dict, rubric_id: str) -> float | None:
    for r in data.get("rubric") or []:
        if r.get("id") == rubric_id:
            return r.get("score")
    return None


def _issues(data: dict) -> list[tuple[float, str, dict]]:
    """Every problem found, as (how far off target, issue id, template values)."""
    speech = data.get("speech") or {}
    out: list[tuple[float, str, dict]] = []

    fpm = speech.get("fillers_per_minute") or 0.0
    tolerance = speech.get("filler_tolerance_per_min") or FILLER_FIGHTER_MAX_PER_MIN
    breakdown = speech.get("filler_breakdown") or {}
    if fpm > tolerance and breakdown:
        top, n = max(breakdown.items(), key=lambda kv: kv[1])
        out.append((fpm / tolerance - 1, "fillers", {"top": top, "n": n, "times": _times(n)}))

    wpm = speech.get("words_per_minute") or 0.0
    lo, hi = speech.get("ideal_wpm_range") or (data.get("scenario") or {}).get("wpm_range") or STEADY_PACE_WPM
    pace = {"wpm": round(wpm), "lo": round(lo), "hi": round(hi)}
    if wpm > hi:
        out.append((wpm / hi - 1, "fast", pace))
    elif 0 < wpm < lo:
        out.append((lo / wpm - 1, "slow", pace))

    agenda = _rubric_score(data, "agenda")
    if agenda is not None and agenda < 60:
        out.append((0.5, "agenda", {}))

    bridges = speech.get("bridges") or []
    if bridges:
        # A talk that is largely in Hindi matters more than a few fillers.
        weight = 0.3 + 0.1 * len(bridges) + 2 * (speech.get("hindi_share") or 0.0)
        out.append((weight, "bridges", {"n": len(bridges), "times": _times(len(bridges))}))

    eye = (data.get("body") or {}).get("eye_contact_rate")
    if eye is not None and eye < EYE_CONTACT_FIX_BELOW:
        out.append(((EYE_CONTACT_ACE - eye) / EYE_CONTACT_ACE, "eye_contact", {"pct": round(eye * 100)}))
    return out


def _try_sentence(issue: str, data: dict) -> str | None:
    if issue == "agenda":
        kw = [k for k in data.get("keywords") or [] if isinstance(k, str)][:3]
        if len(kw) == 3:
            return f"Today I'll cover three points: {kw[0]}, {kw[1]} and {kw[2]}."
        return "Today I'll cover three points, and I'll start with the most important one."
    if issue == "bridges":
        english = [b.get("english") for b in (data.get("speech") or {}).get("bridges") or [] if b.get("english")]
        return english[0] if english else None
    rewrites = data.get("rewrites") or []
    return rewrites[0].get("improved") if rewrites else None


def one_fix(data: dict, lang: str = "en") -> dict:
    """The single biggest thing to fix next time, with a sentence to say again."""
    lang = "hi" if lang == "hi" else "en"
    issues = sorted(_issues(data), key=lambda i: -i[0])
    issue, values = (issues[0][1], issues[0][2]) if issues else ("none", {})
    return {
        "issue": issue,
        "fix_text": _TEXT[issue][lang].format(**values),
        "try_sentence": _TRY_HI.get(issue) if lang == "hi" else None if issue == "none" else _try_sentence(issue, data),
        "language": lang,
    }


def structure(data: dict) -> dict:
    """Presentation structure checks; None where this scenario's rubric doesn't cover it."""
    agenda, close = _rubric_score(data, "agenda"), _rubric_score(data, "conclusion")
    return {
        "points_up_front": None if agenda is None else agenda >= 60,
        "summary": None if close is None else close >= 60,
    }


def badges(data: dict, previous: dict | None = None) -> list[str]:
    """Badges earned this attempt. `previous` is the insight of the user's attempt before it."""
    speech = data.get("speech") or {}
    fpm = speech.get("fillers_per_minute")
    wpm = speech.get("words_per_minute") or 0.0
    eye = (data.get("body") or {}).get("eye_contact_rate")
    earned = []
    if fpm is not None and speech.get("total_words") and fpm < FILLER_FIGHTER_MAX_PER_MIN:
        earned.append("filler_fighter")
    if STEADY_PACE_WPM[0] <= wpm <= STEADY_PACE_WPM[1]:
        earned.append("steady_pace")
    if eye is not None and eye >= EYE_CONTACT_ACE:
        earned.append("eye_contact_ace")
    prev_fpm = ((previous or {}).get("speech") or {}).get("fillers_per_minute")
    if prev_fpm and fpm is not None and fpm <= prev_fpm * COMEBACK_RATIO:
        earned.append("comeback")
    return earned
