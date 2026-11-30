"""
Scoring engine — turns the outputs of all intelligence modules into the final
numbers written to the `communication_scores` table.

All scores are 0-100. Component weights come from the scenario profile (a
job interview leans on content and confidence; public speaking on body
language and pace). Components with no data — e.g. body language when the
camera was off — are dropped and the remaining weights renormalised, so a
missing sensor never silently drags the overall score toward 50.

Confidence is a composite proxy built from:
  - speech: filler density, hedging, repetitions, pace, long pauses
  - voice (prosody): monotone, quiet, trailing off, expressiveness
  - body: eye contact, posture, fidgeting / face touching
"""
import math

from app.intelligence.scenarios import ScenarioProfile
from app.intelligence.types import BodyLanguageAnalysis, NLPAnalysis, SessionScores, SpeechAnalysis

_DEFAULT_WEIGHTS = {"clarity": 0.35, "confidence": 0.25, "engagement": 0.25, "pace": 0.15}


def language_penalty(speech: SpeechAnalysis) -> float:
    """Clarity points lost for Hindi slips: 2 for each slip plus 0.4 for each 1% of Hindi words, up to 30."""
    return min(2.0 * len(speech.bridges) + 40.0 * speech.hindi_share, 30.0)


def compute_scores(
    speech: SpeechAnalysis,
    nlp: NLPAnalysis,
    engagement_score: float = 50.0,   # provided by CV module; default = neutral
    body: BodyLanguageAnalysis | None = None,
    profile: ScenarioProfile | None = None,
    has_engagement: bool = True,
) -> SessionScores:
    """
    Compute the final scores for a completed session.

    Args:
        speech:           Output of the speech analysis pipeline.
        nlp:              Output of the NLP analysis pipeline.
        engagement_score: 0-100 from the CV engagement tracker (optional).
        body:             Body-language analysis (None when no CV samples).
        profile:          Scenario profile supplying weights and pace targets.
        has_engagement:   False when no CV data exists — engagement is then
                          excluded from the overall composite.
    """
    clarity = _clamp(nlp.clarity_score - language_penalty(speech))
    confidence = _compute_confidence_proxy(speech, body)
    engagement = _clamp(body.engagement_score if body else engagement_score)
    pace = _pace_score(speech.words_per_minute, speech.ideal_wpm_range)
    body_score = _clamp(body.body_language_score) if body else None
    content = _clamp(nlp.content_score) if nlp.content_score is not None else None

    weights = dict(profile.weights) if profile else dict(_DEFAULT_WEIGHTS)
    components = {"clarity": clarity, "confidence": confidence, "pace": pace}
    if has_engagement or body is not None:
        components["engagement"] = engagement
    if body_score is not None:
        components["body"] = body_score
    if content is not None:
        components["content"] = content

    active = {k: w for k, w in weights.items() if k in components and w > 0}
    total_w = sum(active.values()) or 1.0
    overall = sum(components[k] * w for k, w in active.items()) / total_w

    return SessionScores(
        clarity_score=round(clarity, 1),
        confidence_score=round(confidence, 1),
        engagement_score=round(engagement, 1),
        overall_score=round(_clamp(overall), 1),
        filler_word_count=speech.filler_count,
        words_per_minute=speech.words_per_minute,
        body_language_score=round(body_score, 1) if body_score is not None else None,
        content_score=round(content, 1) if content is not None else None,
        pace_score=round(pace, 1),
    )


def _compute_confidence_proxy(speech: SpeechAnalysis, body: BodyLanguageAnalysis | None = None) -> float:
    """
    Derive a confidence score from speech, voice, and body signals.

    Starts optimistic (85) and deducts for observable signs of hesitancy,
    with a small bonus for an expressive voice.
    """
    score = 85.0

    if speech.total_words > 0:
        # Filler density: up to -30
        density = speech.filler_count / speech.total_words
        score -= min(density / 0.15 * 30, 30)
        # Hedging per 100 words: up to -10
        hedges_100 = len(speech.hedge_occurrences) / speech.total_words * 100
        score -= min(max(hedges_100 - 1.0, 0) * 3, 10)
        # Stutter repeats: up to -6
        score -= min(len(speech.repetition_occurrences) * 1.5, 6)

    # Pace deviation from the scenario's ideal range
    if speech.pace_label != "normal":
        score -= 15

    # Long pauses
    long_pauses = [p for p in speech.pauses if p.is_long]
    if long_pauses:
        score -= min(len(long_pauses) * 3, 15)

    # Voice
    pr = speech.prosody
    if pr is not None:
        if pr.is_monotone:
            score -= 6
        if pr.is_quiet:
            score -= 6
        score -= min(pr.trailing_off_ratio * 15, 8)
        if pr.expressiveness_score >= 70:
            score += 5

    # Body
    if body is not None:
        if body.eye_contact_rate < 0.5:
            score -= (0.5 - body.eye_contact_rate) * 20
        if body.posture_score is not None and body.posture_score < 60:
            score -= 5
        if (body.fidget_rate or 0) > 0.25:
            score -= 5
        score -= min(body.face_touch_count * 1.5, 6)

    return _clamp(score)


def _pace_score(wpm: float, ideal: tuple[float, float] = (110.0, 170.0)) -> float:
    """
    Bell-shaped score peaking at the centre of the scenario's ideal range.
    Returns 0-100.
    """
    if wpm <= 0:
        return 0.0
    optimal = (ideal[0] + ideal[1]) / 2.0
    sigma = max((ideal[1] - ideal[0]) / 2.0 + 5.0, 25.0)
    score = 100.0 * math.exp(-((wpm - optimal) ** 2) / (2 * sigma ** 2))
    return _clamp(score)


def _clamp(value: float, lo: float = 0.0, hi: float = 100.0) -> float:
    return max(lo, min(hi, value))


def score_summary_text(
    scores: SessionScores,
    nlp: NLPAnalysis,
    speech: SpeechAnalysis | None = None,
    body: BodyLanguageAnalysis | None = None,
) -> dict[str, str]:
    """
    Generate human-readable summary, strengths, weaknesses, and recommendations
    for the Report model. Called after scoring is complete.
    """
    strengths: list[str] = []
    weaknesses: list[str] = []
    recommendations: list[str] = []

    if scores.clarity_score >= 75:
        strengths.append(f"Clear communication (clarity {scores.clarity_score:.0f}/100).")
    else:
        weaknesses.append(f"Clarity needs work ({scores.clarity_score:.0f}/100).")
        recommendations.extend(nlp.suggestions[:2])

    if scores.confidence_score >= 70:
        strengths.append(f"Confident delivery ({scores.confidence_score:.0f}/100).")
    else:
        weaknesses.append(f"Delivery seems hesitant ({scores.confidence_score:.0f}/100).")
        if scores.filler_word_count >= 5:
            recommendations.append(
                f"Reduce filler words — detected {scores.filler_word_count}. "
                "Pause silently instead of filling."
            )

    if scores.filler_word_count == 0:
        strengths.append("No filler words — clean delivery.")

    if speech and speech.bridges:
        weaknesses.append(f"Switched to Hindi ({len(speech.bridges)} in total, {speech.hindi_share * 100:.0f}% of words).")
        recommendations.append("Practise the lines where you switched to Hindi in English.")

    wpm = scores.words_per_minute
    lo, hi = speech.ideal_wpm_range if speech else (110.0, 170.0)
    if lo <= wpm <= hi:
        strengths.append(f"Good speaking pace ({wpm:.0f} wpm).")
    elif wpm > hi:
        weaknesses.append(f"Speaking too fast ({wpm:.0f} wpm). Target {lo:.0f}-{hi:.0f} wpm.")
        recommendations.append("Slow down slightly and add deliberate pauses for emphasis.")
    elif wpm > 0:
        weaknesses.append(f"Speaking too slowly ({wpm:.0f} wpm). Target {lo:.0f}-{hi:.0f} wpm.")
        recommendations.append("Pick up the pace — a slightly faster delivery holds attention better.")

    if speech and speech.prosody:
        if speech.prosody.is_monotone:
            weaknesses.append("Monotone voice — little pitch variation.")
            recommendations.append("Stress key words with a lift in pitch; drop your pitch to end statements.")
        elif speech.prosody.expressiveness_score >= 70:
            strengths.append("Expressive, varied voice.")

    if body:
        if body.eye_contact_rate >= 0.65:
            strengths.append(f"Good eye contact ({body.eye_contact_rate * 100:.0f}%).")
        elif body.eye_contact_rate < 0.5:
            weaknesses.append(f"Limited eye contact ({body.eye_contact_rate * 100:.0f}%).")
            recommendations.append("Look into the camera lens when making key points.")
        if body.posture_score is not None and body.posture_score < 60:
            weaknesses.append("Slouched or closed posture.")
        if (body.fidget_rate or 0) > 0.2 or body.face_touch_count >= 2:
            weaknesses.append("Nervous hand movements (fidgeting / face touching).")
            recommendations.append("Rest your hands together between gestures.")

    for r in nlp.rubric:
        if r.score >= 85:
            strengths.append(f"{r.label}: {r.feedback}")
        elif r.score < 50:
            weaknesses.append(f"{r.label} — missing or weak.")

    if nlp.knowledge_gap_notes:
        weaknesses.extend(nlp.knowledge_gap_notes[:2])
        recommendations.append("Elaborate on areas flagged as incomplete or vague.")

    recommendations.extend(d for d in nlp.drills[:2] if d not in recommendations)

    summary = nlp.coach_summary or (
        f"Overall score: {scores.overall_score:.0f}/100. "
        + (f"Strong on: {'; '.join(strengths[:2])} " if strengths else "")
        + (f"Focus on: {'; '.join(weaknesses[:2])}" if weaknesses else "Good session overall.")
    )

    return {
        "summary": summary,
        "strengths": " ".join(strengths) or "—",
        "weaknesses": " ".join(weaknesses) or "—",
        "recommendations": " ".join(dict.fromkeys(recommendations)) or "Keep practising!",
    }
