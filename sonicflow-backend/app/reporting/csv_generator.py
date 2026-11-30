"""
CSV report generator. Produces two sheets worth of data merged into one file
with a blank separator row:
  - Sheet 1: session metadata + scores
  - Sheet 2: feedback event timeline

Using Python's built-in csv module rather than pandas to keep the dependency
footprint small.
"""
import csv
import io


def build_csv(
    session_id: str,
    scenario_name: str,
    started_at: str,
    duration_seconds: int | None,
    scores: dict,
    report_text: dict,
    feedback_events: list[dict],
    insights: dict | None = None,
) -> bytes:
    """
    Generate a UTF-8 CSV report and return raw bytes.
    The BOM prefix makes it open correctly in Excel on all platforms.
    """
    buf = io.StringIO()
    writer = csv.writer(buf)

    # ---- Section 1: session metadata ----
    writer.writerow(["SonicFlow Session Report"])
    writer.writerow([])
    writer.writerow(["Session ID", session_id])
    writer.writerow(["Scenario", scenario_name])
    writer.writerow(["Date", started_at[:10]])
    writer.writerow(["Duration (s)", duration_seconds or ""])
    writer.writerow([])

    # ---- Section 2: scores ----
    writer.writerow(["SCORES"])
    writer.writerow(["Metric", "Score"])
    writer.writerow(["Overall", round(scores.get("overall", 0), 1)])
    writer.writerow(["Clarity", round(scores.get("clarity", 0), 1)])
    writer.writerow(["Confidence", round(scores.get("confidence", 0), 1)])
    writer.writerow(["Engagement", round(scores.get("engagement", 0), 1)])
    writer.writerow(["Filler words", scores.get("filler_count", 0)])
    writer.writerow(["Words per minute", round(scores.get("wpm", 0), 1)])
    for label, key in [("Body language", "body_language"), ("Content", "content")]:
        if scores.get(key) is not None:
            writer.writerow([label, round(scores[key], 1)])
    writer.writerow([])

    if insights:
        _write_insights(writer, insights)

    # ---- Section 3: report text ----
    writer.writerow(["REPORT"])
    for label, key in [("Summary", "summary"), ("Strengths", "strengths"),
                       ("Areas to Improve", "weaknesses"), ("Recommendations", "recommendations")]:
        writer.writerow([label, report_text.get(key, "—")])
    writer.writerow([])

    # ---- Section 4: feedback events ----
    writer.writerow(["FEEDBACK TIMELINE"])
    writer.writerow(["Timestamp (s)", "Category", "Severity", "Message", "Source"])
    for ev in feedback_events:
        writer.writerow([
            round(ev.get("timestamp_offset_seconds", 0), 1),
            ev.get("category", ""),
            ev.get("severity", ""),
            ev.get("message", ""),
            ev.get("source_module", ""),
        ])

    # ---- Section 5: filler timeline ----
    fillers = ((insights or {}).get("speech") or {}).get("filler_timeline") or []
    if fillers:
        writer.writerow([])
        writer.writerow(["FILLER TIMELINE"])
        writer.writerow(["Timestamp (s)", "Word", "Kind"])
        for f in fillers:
            writer.writerow([round(f.get("t", 0), 1), f.get("word", ""), f.get("kind", "")])

    # UTF-8 BOM for Excel compatibility
    return ("\ufeff" + buf.getvalue()).encode("utf-8")


def _write_insights(writer, ins: dict) -> None:
    sp = ins.get("speech") or {}
    if sp:
        writer.writerow(["SPEECH DETAILS"])
        writer.writerow(["Fillers per minute", sp.get("fillers_per_minute", 0)])
        for word, count in (sp.get("filler_breakdown") or {}).items():
            writer.writerow([f"Filler: {word}", count])
        if "slips_per_minute" in sp:
            writer.writerow(["Hindi slips", len(sp.get("bridges") or [])])
            writer.writerow(["Hindi slips per minute", sp["slips_per_minute"]])
            writer.writerow(["Hindi words (%)", round(sp.get("hindi_share", 0) * 100, 1)])
        writer.writerow(["Hedges", sp.get("hedge_count", 0)])
        writer.writerow(["Repetitions", sp.get("repetition_count", 0)])
        writer.writerow(["Articulation rate (wpm)", sp.get("articulation_rate", 0)])
        writer.writerow(["Long pauses", (sp.get("pauses") or {}).get("long_count", 0)])
        writer.writerow([])
    voice = ins.get("voice")
    if voice:
        writer.writerow(["VOICE"])
        writer.writerow(["Pitch variation (semitones)", voice.get("pitch_variability_st")])
        writer.writerow(["Monotone", voice.get("is_monotone")])
        writer.writerow(["Trailing off ratio", voice.get("trailing_off_ratio")])
        writer.writerow([])
    body = ins.get("body")
    if body:
        writer.writerow(["BODY LANGUAGE"])
        for label, key in [("Eye contact rate", "eye_contact_rate"), ("Head stability", "head_stability"),
                           ("Posture", "posture_score"), ("Gesture activity", "gesture_activity"),
                           ("Fidget rate", "fidget_rate"), ("Face touches", "face_touch_count"),
                           ("Look-away episodes", "looking_away_events"), ("Nods", "nod_count")]:
            writer.writerow([label, body.get(key)])
        writer.writerow([])
    rubric = ins.get("rubric") or []
    if rubric:
        writer.writerow(["SCENARIO RUBRIC"])
        writer.writerow(["Criterion", "Score", "Feedback", "Evidence"])
        for r in rubric:
            writer.writerow([r.get("label"), r.get("score"), r.get("feedback"), r.get("evidence")])
        writer.writerow([])
    rewrites = ins.get("rewrites") or []
    if rewrites:
        writer.writerow(["REWRITES"])
        writer.writerow(["Original", "Improved", "Why"])
        for r in rewrites:
            writer.writerow([r.get("original"), r.get("improved"), r.get("why")])
        writer.writerow([])
    drills = ins.get("drills") or []
    if drills:
        writer.writerow(["PRACTICE DRILLS"])
        for d in drills:
            writer.writerow([d])
        writer.writerow([])
