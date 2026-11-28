"""
NLP enrichment — the expensive pass run once per session on the full
transcript. Called asynchronously after session end so it doesn't block the
HTTP response.

Always builds a heuristic baseline first (clarity score, scenario rubric,
sentence rewrites, drills — see coach.py). If OPENAI_API_KEY is set, GPT
re-marks the same rubric with real language understanding, writes better
rewrites of the speaker's own sentences, and spots knowledge gaps. Any field
GPT omits or gets wrong falls back to the heuristic value, so the session is
always fully scored.
"""
import json
import logging
from collections import Counter

from openai import AsyncOpenAI

from app.config import settings
from app.intelligence.nlp.clarity import compute_clarity_score, detect_vague_statements
from app.intelligence.nlp.coach import build_drills, build_rewrites, content_score, evaluate_rubric
from app.intelligence.nlp.tokeniser import split_sentences
from app.intelligence.scenarios import ScenarioProfile, get_profile
from app.intelligence.types import (
    BodyLanguageAnalysis,
    NLPAnalysis,
    Rewrite,
    RubricItem,
    SpeechAnalysis,
)

log = logging.getLogger(__name__)

_SYSTEM_PROMPT = """\
You are an expert communication coach analysing a spoken practice session.
You receive the scenario, its marking rubric, delivery metrics measured by
software, and the transcript. Return ONLY a JSON object with these keys:

{
  "clarity_score":       <integer 0-100: structure, precision, ease of following>,
  "content_score":       <integer 0-100: how well the content meets the scenario goal>,
  "rubric": [{"id": <rubric id>, "score": <0-100>, "feedback": <one specific sentence>,
              "evidence": <short verbatim quote from the transcript, or "">}],
  "rewrites": [{"original": <a sentence copied VERBATIM from the transcript>,
                "improved": <how a skilled speaker would say it>,
                "why": <one sentence on what changed>}],
  "knowledge_gap_notes": [<a specific missing explanation, unsupported claim, or vague point>],
  "suggestions":         [<concrete, actionable improvement>],
  "drills":              [<a short practice exercise targeting the weakest area>],
  "topic_keywords":      [<3-8 key topics>],
  "summary":             <2-3 sentences: overall verdict, top strength, top priority>
}

Rules:
- Mark every rubric id you are given. Be strict but fair, like a real assessor.
- Rewrites: pick the 2-4 sentences with the most room for improvement (fillers,
  hedging, rambling, weak verbs). Keep the speaker's meaning and voice.
- Reference the delivery metrics where relevant (e.g. filler clusters, pace).
- Never invent facts about the speaker; critique only what is in the transcript.
"""


def _heuristic(
    full_text: str,
    filler_count: int,
    profile: ScenarioProfile,
    speech: SpeechAnalysis | None,
    body: BodyLanguageAnalysis | None,
    word_times: dict[int, float] | None,
) -> NLPAnalysis:
    clarity = compute_clarity_score(full_text, filler_count)
    sentences = split_sentences(full_text)
    vague = detect_vague_statements(sentences)
    rubric = evaluate_rubric(full_text, profile)
    duration = speech.duration_seconds if speech else 0.0

    notes = [
        f"Vague statement: \"{s[:100]}…\"" if len(s) > 100 else f"Vague statement: \"{s}\""
        for s in vague[:4]
    ]
    suggestions: list[str] = []
    if vague:
        suggestions.append(
            "Replace vague qualifiers ('kind of', 'basically', 'and stuff') with a specific example or figure."
        )
    if clarity < 60:
        suggestions.append(
            "Try shorter sentences (10-20 words). Break long compound ideas into two sentences."
        )
    for r in rubric:
        if r.score < 60:
            suggestions.append(r.feedback.replace("Missing. ", "").replace("Partly there. ", ""))

    STOP = {"the", "a", "an", "is", "are", "was", "were", "and", "or", "but", "i", "you", "we",
            "they", "it", "to", "of", "in", "that", "this", "for", "on", "with", "as", "be", "at",
            "by", "from", "have", "just", "like", "really", "then", "there", "what", "when",
            "about", "would", "could", "because", "basically", "actually", "think", "know"}
    words = [w.lower().strip(".,!?;:'\"") for w in full_text.split() if len(w) > 3]
    keywords = [w for w, _ in Counter(w for w in words if w not in STOP).most_common(8)]

    drills = build_drills(speech, body, rubric, profile) if speech else []

    return NLPAnalysis(
        clarity_score=clarity,
        knowledge_gap_notes=notes,
        suggestions=suggestions[:5],
        topic_keywords=keywords,
        content_score=content_score(rubric, duration, profile),
        rubric=rubric,
        rewrites=build_rewrites(full_text, word_times),
        drills=drills,
        source="heuristic",
    )


def _metrics_block(speech: SpeechAnalysis | None, body: BodyLanguageAnalysis | None) -> str:
    lines: list[str] = []
    if speech:
        lo, hi = speech.ideal_wpm_range
        lines.append(f"- Duration: {speech.duration_seconds:.0f}s, {speech.total_words} words")
        lines.append(f"- Pace: {speech.words_per_minute:.0f} wpm (target {lo:.0f}-{hi:.0f}), "
                     f"pace variability {speech.pace_variability:.0f} wpm")
        lines.append(f"- Fillers: {speech.filler_count} ({speech.fillers_per_minute:.1f}/min): "
                     f"{dict(list(speech.filler_breakdown().items())[:6])}")
        lines.append(f"- Hedges: {len(speech.hedge_occurrences)}, repeats: {len(speech.repetition_occurrences)}, "
                     f"long pauses: {sum(1 for p in speech.pauses if p.is_long)}")
        if speech.prosody:
            p = speech.prosody
            lines.append(f"- Voice: pitch variation {p.pitch_variability_st:.1f} semitones"
                         f"{' (monotone)' if p.is_monotone else ''}, trailing off {p.trailing_off_ratio:.0%}"
                         f"{', quiet' if p.is_quiet else ''}")
    if body:
        lines.append(f"- Eye contact {body.eye_contact_rate:.0%}, head stability {body.head_stability:.0f}/100, "
                     f"posture {body.posture_score if body.posture_score is not None else 'n/a'}, "
                     f"fidgeting {body.fidget_rate if body.fidget_rate is not None else 'n/a'}, "
                     f"face touches {body.face_touch_count}")
    return "\n".join(lines) or "- (no metrics)"


def _clamp_score(v, default: float) -> float:
    try:
        return max(0.0, min(100.0, float(v)))
    except (TypeError, ValueError):
        return default


def _merge(gpt: dict, base: NLPAnalysis, profile: ScenarioProfile, full_text: str) -> NLPAnalysis:
    labels = {c.id: c.label for c in profile.rubric}
    base_by_id = {r.id: r for r in base.rubric}
    rubric: list[RubricItem] = []
    gpt_rubric = {str(r.get("id")): r for r in gpt.get("rubric", []) if isinstance(r, dict)}
    for cid, label in labels.items():
        g = gpt_rubric.get(cid)
        b = base_by_id.get(cid)
        if g:
            rubric.append(RubricItem(
                id=cid, label=label,
                score=_clamp_score(g.get("score"), b.score if b else 50.0),
                feedback=str(g.get("feedback") or (b.feedback if b else "")),
                evidence=str(g.get("evidence") or (b.evidence if b else "")),
            ))
        elif b:
            rubric.append(b)

    lowered = full_text.lower()
    rewrites: list[Rewrite] = []
    for r in gpt.get("rewrites", []):
        if not isinstance(r, dict) or not r.get("original") or not r.get("improved"):
            continue
        original = str(r["original"]).strip()
        # Only keep rewrites anchored in what the speaker actually said.
        if original.lower()[:40] not in lowered:
            continue
        ts = next((b.timestamp for b in base.rewrites if b.original[:30].lower() == original[:30].lower()), None)
        rewrites.append(Rewrite(original=original, improved=str(r["improved"]).strip(),
                                why=str(r.get("why", "")).strip(), timestamp=ts))

    def _strs(key: str, fallback: list[str], n: int) -> list[str]:
        vals = [str(v).strip() for v in gpt.get(key, []) if str(v).strip()]
        return vals[:n] if vals else fallback

    return NLPAnalysis(
        clarity_score=_clamp_score(gpt.get("clarity_score"), base.clarity_score),
        content_score=_clamp_score(gpt.get("content_score"), base.content_score or 60.0),
        knowledge_gap_notes=_strs("knowledge_gap_notes", base.knowledge_gap_notes, 5),
        suggestions=_strs("suggestions", base.suggestions, 6),
        topic_keywords=_strs("topic_keywords", base.topic_keywords, 8),
        rubric=rubric,
        rewrites=rewrites or base.rewrites,
        drills=_strs("drills", base.drills, 4),
        coach_summary=str(gpt.get("summary") or "").strip(),
        source="gpt",
    )


async def enrich_with_gpt(
    full_text: str,
    filler_count: int = 0,
    scenario: str = "general practice",
    profile: ScenarioProfile | None = None,
    speech: SpeechAnalysis | None = None,
    body: BodyLanguageAnalysis | None = None,
    word_times: dict[int, float] | None = None,
) -> NLPAnalysis:
    """
    Run the GPT enrichment pass. Falls back gracefully if the API key is
    missing or the call fails, so the session still gets scored.
    """
    profile = profile or get_profile(None)
    base = _heuristic(full_text, filler_count, profile, speech, body, word_times)

    if not full_text.strip():
        return base

    if not settings.OPENAI_API_KEY:
        log.info("OPENAI_API_KEY not set — using heuristic NLP analysis only.")
        return base

    client = AsyncOpenAI(api_key=settings.OPENAI_API_KEY)

    rubric_lines = "\n".join(f"- {c.id}: {c.label} — {c.description}" for c in profile.rubric)
    user_prompt = (
        f"Scenario: {scenario} — goal: {profile.goal}\n\n"
        f"Rubric:\n{rubric_lines}\n\n"
        f"Delivery metrics:\n{_metrics_block(speech, body)}\n\n"
        f"Transcript:\n{full_text[:12000]}"   # cap keeps cost predictable
    )

    try:
        response = await client.chat.completions.create(
            model=settings.OPENAI_MODEL,
            temperature=0.2,           # low temp for consistent scoring
            max_tokens=1800,
            response_format={"type": "json_object"},
            messages=[
                {"role": "system", "content": _SYSTEM_PROMPT},
                {"role": "user", "content": user_prompt},
            ],
        )
        raw = response.choices[0].message.content or ""
        parsed = json.loads(raw)
        if not isinstance(parsed, dict):
            raise json.JSONDecodeError("not an object", raw, 0)
        return _merge(parsed, base, profile, full_text)

    except json.JSONDecodeError as e:
        log.warning("GPT returned invalid JSON: %s — falling back to heuristic.", e)
    except Exception as e:  # noqa: BLE001
        log.warning("GPT call failed (%s) — falling back to heuristic.", e)

    return base


async def run_nlp_pipeline(
    full_text: str,
    filler_count: int = 0,
    scenario: str = "general practice",
    profile: ScenarioProfile | None = None,
    speech: SpeechAnalysis | None = None,
    body: BodyLanguageAnalysis | None = None,
    word_times: dict[int, float] | None = None,
) -> NLPAnalysis:
    """Public entry point: runs the full NLP pipeline for a completed session."""
    return await enrich_with_gpt(full_text, filler_count, scenario, profile, speech, body, word_times)
