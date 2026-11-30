"""
Heuristic coaching — runs with no network access and is the fallback (and
baseline) for the GPT pass.

  - evaluate_rubric(): marks the transcript against the scenario rubric
    (STAR for interviews, signposting for presentations, ...) using the
    phrase patterns in scenarios.py, quoting the sentence that earned credit.
  - build_rewrites(): picks the user's own weakest sentences (filler-heavy,
    hedged, run-on) and shows a cleaned-up version with what changed and why.
  - build_drills(): 2-4 concrete practice exercises targeting the weakest areas.
"""
import re

from app.intelligence.nlp.tokeniser import split_sentences
from app.intelligence.scenarios import ScenarioProfile
from app.intelligence.speech.fillers import detect_disfluencies
from app.intelligence.types import (
    BodyLanguageAnalysis,
    Rewrite,
    RubricItem,
    SpeechAnalysis,
)

LONG_SENTENCE_WORDS = 28

_HEDGE_DROP = {"i think", "i guess", "i suppose", "i feel like", "maybe", "perhaps",
               "probably", "possibly", "somewhat", "kind of", "sort of"}


# ---------------------------------------------------------------------------
# Rubric
# ---------------------------------------------------------------------------

def evaluate_rubric(text: str, profile: ScenarioProfile) -> list[RubricItem]:
    sentences = split_sentences(text)
    items: list[RubricItem] = []
    for crit in profile.rubric:
        hits = 0
        evidence = ""
        for pat in crit.compiled():
            anchored = pat.pattern.startswith("^")
            pool = sentences[:2] if anchored else sentences
            for s in pool:
                found = len(pat.findall(s)) if not anchored else (1 if pat.search(s) else 0)
                if found:
                    hits += found
                    if not evidence:
                        evidence = s if len(s) <= 160 else s[:157] + "…"
        if hits >= crit.min_hits:
            score, fb = 90.0, f"Done well — {crit.description[0].lower()}{crit.description[1:]}"
        elif hits > 0:
            score, fb = 60.0, f"Partly there. {crit.tip}"
        else:
            score, fb = 25.0, f"Missing. {crit.tip}"
        items.append(RubricItem(id=crit.id, label=crit.label, score=score, feedback=fb, evidence=evidence))
    return items


def content_score(rubric: list[RubricItem], duration: float, profile: ScenarioProfile) -> float:
    if not rubric:
        return 60.0
    score = sum(r.score for r in rubric) / len(rubric)
    lo, hi = profile.target_duration
    if duration and duration < lo:
        score -= min((lo - duration) / lo * 20, 20)
    elif duration and duration > hi * 1.5:
        score -= 10
    return round(max(0.0, min(100.0, score)), 1)


# ---------------------------------------------------------------------------
# Rewrites
# ---------------------------------------------------------------------------

def _sentence_start_times(sentences: list[str], word_times: dict[int, float]) -> list[float | None]:
    out: list[float | None] = []
    idx = 0
    for s in sentences:
        out.append(word_times.get(idx))
        idx += len(s.split())
    return out


def drop_words(words: list[str], drop: set[int]) -> str:
    """Join `words` without those at `drop`, tidying the punctuation left behind."""
    kept: list[str] = []
    for i, w in enumerate(words):
        if i in drop:
            # Keep sentence-ending punctuation that was attached to a dropped word.
            tail = re.search(r"[.!?]+[\"')\]]*$", w)
            if tail and kept:
                # A dropped tag ("…, right?") made it a question; the statement isn't one.
                end = "." if "?" in tail.group(0) else tail.group(0)
                kept[-1] = kept[-1].rstrip(",;:") + end
            elif w.endswith(",") and kept and kept[-1].endswith(","):
                # "It was, like, hard" -> "It was hard": drop the comma pair.
                kept[-1] = kept[-1][:-1]
            continue
        kept.append(w)

    text = " ".join(kept)
    # Only punctuation standing alone is tidied, so ".NET" and ".5" keep their space.
    text = re.sub(r"\s+([,.!?;:])(?=\s|$)", r"\1", text)
    text = re.sub(r"([,;:])\s*([,;:.!?])(?=\s|$)", r"\2", text)
    text = re.sub(r"^[,;:\s]+", "", text)
    return re.sub(r"\s{2,}", " ", text).strip()


def improve_sentence(sentence: str) -> tuple[str, list[str]]:
    """Return (improved sentence, list of change descriptions)."""
    words = sentence.split()
    hits = detect_disfluencies(sentence)
    drop: set[int] = set()
    fillers: list[str] = []
    hedges: list[str] = []
    repeats = 0
    for h in hits:
        n = len(h.word.split())
        if h.kind in ("vocal", "verbal", "vague"):
            drop.update(range(h.position, h.position + n))
            fillers.append(h.word)
        elif h.kind == "repetition":
            drop.add(h.position)
            repeats += 1
        elif h.kind == "hedge" and h.word in _HEDGE_DROP:
            drop.update(range(h.position, h.position + n))
            hedges.append(h.word)

    improved = drop_words(words, drop)

    changes: list[str] = []
    if fillers:
        uniq = list(dict.fromkeys(fillers))
        changes.append(f"removed {len(fillers)} filler{'s' if len(fillers) > 1 else ''} ({', '.join(uniq[:4])})")
    if hedges:
        changes.append(f"dropped hedging ({', '.join(dict.fromkeys(hedges))}) so the point lands with conviction")
    if repeats:
        changes.append("removed a stutter repeat")

    if len(improved.split()) > LONG_SENTENCE_WORDS:
        split = _split_run_on(improved)
        if split != improved:
            improved = split
            changes.append(f"split a {len(sentence.split())}-word run-on into two sentences")

    if improved:
        improved = improved[0].upper() + improved[1:]
        if improved[-1] not in ".!?":
            improved += "."
    return improved, changes


def _split_run_on(s: str) -> str:
    words = s.split()
    mid = len(words) // 2
    best = None
    for i, w in enumerate(words):
        lw = w.lower().strip(",")
        if 6 <= i <= len(words) - 6 and lw in {"and", "so", "but", "because", "which"}:
            if best is None or abs(i - mid) < abs(best - mid):
                best = i
    if best is None:
        return s
    first = " ".join(words[:best]).rstrip(",;") + "."
    joiner = words[best].lower().strip(",")
    rest = words[best + 1:]
    if joiner in {"and", "which"}:
        second = " ".join(rest)
    elif joiner == "so":
        second = "So " + " ".join(rest)
    elif joiner == "but":
        second = "But " + " ".join(rest)
    else:
        second = "That's because " + " ".join(rest)
    second = second[0].upper() + second[1:]
    return f"{first} {second}"


def build_rewrites(text: str, word_times: dict[int, float] | None = None, limit: int = 4) -> list[Rewrite]:
    sentences = split_sentences(text)
    starts = _sentence_start_times(sentences, word_times or {})
    scored: list[tuple[float, int]] = []
    for i, s in enumerate(sentences):
        n_words = len(s.split())
        if n_words < 5:
            continue
        hits = detect_disfluencies(s)
        badness = (
            sum(2 for h in hits if h.kind in ("vocal", "verbal", "vague"))
            + sum(1 for h in hits if h.kind in ("hedge", "repetition"))
            + (2 if n_words > LONG_SENTENCE_WORDS else 0)
        )
        if badness >= 2:
            scored.append((badness, i))
    scored.sort(key=lambda x: (-x[0], x[1]))

    out: list[Rewrite] = []
    for _, i in scored[:limit]:
        original = sentences[i]
        improved, changes = improve_sentence(original)
        if not changes or improved.lower().strip(".") == original.lower().strip("."):
            continue
        why = changes[0][0].upper() + changes[0][1:] + ("; " + "; ".join(changes[1:]) if len(changes) > 1 else "") + "."
        out.append(Rewrite(original=original, improved=improved, why=why, timestamp=starts[i]))
    out.sort(key=lambda r: r.timestamp if r.timestamp is not None else 0)
    return out


# ---------------------------------------------------------------------------
# Drills
# ---------------------------------------------------------------------------

def build_drills(
    speech: SpeechAnalysis,
    body: BodyLanguageAnalysis | None,
    rubric: list[RubricItem],
    profile: ScenarioProfile,
) -> list[str]:
    drills: list[tuple[int, str]] = []
    lo, hi = speech.ideal_wpm_range

    if speech.fillers_per_minute > profile.filler_tolerance_per_min:
        drills.append((10, "Pause-for-filler drill: talk for 60 seconds on any object in the room. "
                           "Each time you feel an 'um' or 'like' coming, close your lips and pause one beat instead. "
                           "Record it and count — aim to halve your fillers."))
    if speech.pace_label == "fast":
        drills.append((8, f"Pace drill: read a paragraph aloud and mark a '/' after every comma and full stop. "
                          f"Pause on each slash. Target {lo:.0f}–{hi:.0f} wpm."))
    elif speech.pace_label == "slow":
        drills.append((7, "Energy drill: summarise your answer in 30 seconds, then in 20. "
                          "Compressing forces a brisker, more decisive delivery."))
    if len(speech.hedge_occurrences) >= 4:
        drills.append((6, "Conviction drill: write your three key points as statements with no 'I think', "
                          "'maybe', or 'kind of'. Say each one out loud while looking into the camera."))
    if speech.prosody and speech.prosody.is_monotone:
        drills.append((7, "Vocal variety drill: pick one sentence and say it four times, stressing a different "
                          "word each time. Then deliver your opener with that same emphasis."))
    if body:
        if body.eye_contact_rate < 0.55:
            drills.append((8, "Camera-lens drill: put a small sticker next to your webcam. Deliver each sentence "
                              "to the sticker, only glancing down between sentences."))
        if (body.fidget_rate or 0) > 0.2 or body.face_touch_count >= 2:
            drills.append((6, "Anchor drill: start with hands lightly together at waist height. Only lift them "
                              "to gesture on a key word, then return to the anchor."))
        if body.posture_score is not None and body.posture_score < 65:
            drills.append((5, "Posture reset: before speaking, roll shoulders up-back-down and sit/stand tall. "
                              "Re-check posture every time you change topic."))
        if body.head_stability < 55:
            drills.append((5, "Steady-head drill: practise one minute balancing your gaze on the lens. "
                              "Move your head only to emphasise a key point."))
    missed = sorted([r for r in rubric if r.score < 60], key=lambda r: r.score)
    tip_by_id = {c.id: c.tip for c in profile.rubric}
    for r in missed[:2]:
        if tip_by_id.get(r.id):
            drills.append((9, f"{r.label}: {tip_by_id[r.id]}"))

    drills.sort(key=lambda d: -d[0])
    out = [d for _, d in drills[:4]]
    if not out:
        out.append("Raise the bar: repeat this scenario with a harder prompt and a 20% shorter time limit.")
    return out


def coach_summary(
    overall: float,
    speech: SpeechAnalysis,
    body: BodyLanguageAnalysis | None,
    rubric: list[RubricItem],
    profile: ScenarioProfile,
) -> str:
    strengths: list[str] = []
    focus: list[str] = []
    if speech.fillers_per_minute <= profile.filler_tolerance_per_min / 2:
        strengths.append("clean, filler-light delivery")
    elif speech.fillers_per_minute > profile.filler_tolerance_per_min:
        focus.append(f"cutting fillers ({speech.fillers_per_minute:.1f}/min)")
    if speech.pace_label == "normal":
        strengths.append("a comfortable pace")
    else:
        focus.append(f"pace ({speech.words_per_minute:.0f} wpm, {speech.pace_label})")
    if body:
        if body.eye_contact_rate >= 0.65:
            strengths.append("steady eye contact")
        elif body.eye_contact_rate < 0.5:
            focus.append("eye contact")
    good = [r.label.lower() for r in rubric if r.score >= 85]
    weak = [r.label.lower() for r in rubric if r.score < 50]
    strengths += good[:2]
    focus += weak[:2]

    verdict = ("Excellent session" if overall >= 80 else "Solid session" if overall >= 65
               else "Good foundation" if overall >= 50 else "Early days — plenty of room to grow")
    s = f"{verdict} for {profile.display_name.lower()} ({overall:.0f}/100)."
    if strengths:
        s += f" You showed {', '.join(strengths[:3])}."
    if focus:
        s += f" Biggest gains next time: {', '.join(focus[:3])}."
    return s
