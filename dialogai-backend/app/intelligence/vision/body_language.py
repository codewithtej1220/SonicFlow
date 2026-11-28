"""
Body-language analysis over the engagement samples posted by the browser's
MediaPipe pipeline (face landmarker + pose landmarker) every ~2 seconds.

Each sample is a plain dict:
    t              seconds from session start
    eye_contact    bool
    attention      0-100
    expression     str
    yaw / pitch    degrees (calibrated so 0 = looking at the camera)
    body           dict | None — optional richer metrics:
        face_present   0-1   share of frames with a face in frame
        head_movement  deg/s mean angular head speed
        nods, shakes   int   head-nod / head-shake gestures detected
        roll           deg   head tilt
        looking_down   0-1
        smile          0-1
        body_visible   0-1   share of frames with shoulders visible
        posture        0-100 upright = 100
        slouch         0-1
        gesture        0-1   share of frames with purposeful hand movement
        fidget         0-1   share of frames with small repetitive hand motion
        face_touch     int   face-touch events
        arms_crossed   0-1
        sway           0-1   lateral body sway

Produces a BodyLanguageAnalysis with engagement and body-language scores and
timestamped feedback events (looking away at 01:12, slouching from 02:30, …).
"""
from collections import Counter
from statistics import mean

from app.intelligence.types import BodyLanguageAnalysis

SAMPLE_SECONDS = 2.0


def _fmt(t: float) -> str:
    m, s = divmod(int(max(t, 0)), 60)
    return f"{m:02d}:{s:02d}"


def _runs(flags: list[bool], times: list[float], min_len: int) -> list[tuple[float, float]]:
    """Contiguous runs of True with at least min_len samples -> (start, duration)."""
    runs: list[tuple[float, float]] = []
    start = None
    count = 0
    for flag, t in zip(flags + [False], times + [times[-1] if times else 0.0]):
        if flag:
            if start is None:
                start = t
            count += 1
        else:
            if start is not None and count >= min_len:
                runs.append((start, count * SAMPLE_SECONDS))
            start, count = None, 0
    return runs


def _metric(samples: list[dict], key: str) -> list[float]:
    out = []
    for s in samples:
        body = s.get("body") or {}
        v = body.get(key)
        if isinstance(v, (int, float)):
            out.append(float(v))
    return out


def analyse_body_language(samples: list[dict]) -> BodyLanguageAnalysis | None:
    if not samples:
        return None

    samples = sorted(samples, key=lambda s: s.get("t", 0.0))
    times = [float(s.get("t", 0.0)) for s in samples]
    n = len(samples)
    feedback: list[dict] = []

    presence = [(s.get("body") or {}).get("face_present", 1.0) for s in samples]
    present = [p >= 0.5 for p in presence]
    present_samples = [s for s, p in zip(samples, present) if p] or samples

    eye = [bool(s.get("eye_contact")) for s in present_samples]
    eye_rate = sum(eye) / len(eye)
    attention = mean(float(s.get("attention", 50.0)) for s in present_samples)

    # --- out of frame ---
    out_flags = [not p for p in present]
    out_runs = _runs(out_flags, times, 2)
    out_seconds = sum(1 for f in out_flags if f) * SAMPLE_SECONDS
    for start, dur in out_runs[:3]:
        feedback.append(_ev("body_language", "warning",
                            f"You left the camera frame for ~{dur:.0f}s at {_fmt(start)}. "
                            "Stay centred so your audience can read your expressions.", start))

    # --- looking away (face present but no eye contact for >= 6s) ---
    away_flags = [p and not bool(s.get("eye_contact")) for s, p in zip(samples, present)]
    away_runs = _runs(away_flags, times, 3)
    for start, dur in sorted(away_runs, key=lambda r: -r[1])[:4]:
        down = [abs(float(s.get("pitch") or 0)) for s in samples if start <= s.get("t", 0) < start + dur]
        where = "down (notes/screen?)" if down and mean(down) > 12 else "away from the camera"
        feedback.append(_ev("eye_contact", "warning",
                            f"Looked {where} for ~{dur:.0f}s at {_fmt(start)}. "
                            "Glance at notes briefly, then return to the lens.", start))

    if eye_rate >= 0.7:
        feedback.append(_ev("eye_contact", "positive",
                            f"Strong eye contact — {eye_rate * 100:.0f}% of the session.", 0.0))
    elif eye_rate < 0.45:
        feedback.append(_ev("eye_contact", "warning",
                            f"Eye contact only {eye_rate * 100:.0f}% of the time. "
                            "Aim for 60–70%: look into the camera lens, not at your own video.", 0.0))

    # --- head movement ---
    movement = _metric(samples, "head_movement")
    nods = int(sum(_metric(samples, "nods")))
    shakes = int(sum(_metric(samples, "shakes")))
    if movement:
        avg_move = mean(movement)
        head_stability = _clamp(100 - max(avg_move - 6.0, 0) * 3.2)
        restless = [float((s.get("body") or {}).get("head_movement") or 0) > 30 for s in samples]
        for start, dur in _runs(restless, times, 3)[:2]:
            feedback.append(_ev("head_movement", "warning",
                                f"Restless head movement around {_fmt(start)} (~{dur:.0f}s). "
                                "Keep your head steady and let gestures carry emphasis.", start))
        if avg_move > 25 and not any(e["category"] == "head_movement" for e in feedback):
            feedback.append(_ev("head_movement", "warning",
                                f"Frequent head movement (avg {avg_move:.0f}°/s) can look nervous. "
                                "Anchor your head and move it deliberately.", 0.0))
    else:
        yaws = [abs(float(s.get("yaw") or 0)) for s in present_samples]
        head_stability = _clamp(100 - max(mean(yaws) - 5, 0) * 3) if yaws else 70.0

    minutes = max(n * SAMPLE_SECONDS / 60.0, 0.5)
    if nods / minutes > 18:
        feedback.append(_ev("head_movement", "info",
                            f"Lots of nodding ({nods} nods). Nodding while *you* speak can read as "
                            "seeking approval — save it for agreeing with others.", 0.0))
    if shakes >= 4:
        feedback.append(_ev("head_movement", "info",
                            f"{shakes} head shakes detected. Watch for shaking your head while making "
                            "a positive point — it sends a mixed signal.", 0.0))

    rolls = [abs(v) for v in _metric(samples, "roll")]
    if rolls and mean(rolls) > 12:
        feedback.append(_ev("head_movement", "info",
                            f"Head often tilted (~{mean(rolls):.0f}°). A level head reads as more assured.", 0.0))

    # --- posture ---
    body_samples = [s for s in samples if (s.get("body") or {}).get("body_visible", 0) >= 0.5]
    posture_score = None
    if body_samples:
        postures = [float(s["body"]["posture"]) for s in body_samples if isinstance(s["body"].get("posture"), (int, float))]
        posture_score = round(mean(postures), 1) if postures else None
        slouch_flags = [(s.get("body") or {}).get("slouch", 0) >= 0.5 for s in samples]
        for start, dur in _runs(slouch_flags, times, 4)[:2]:
            feedback.append(_ev("posture", "warning",
                                f"Slouching from {_fmt(start)} for ~{dur:.0f}s. "
                                "Sit tall, shoulders back — it also steadies your voice.", start))
        if posture_score is not None and posture_score >= 80:
            feedback.append(_ev("posture", "positive", "Upright, open posture throughout — looks confident.", 0.0))
        sways = _metric(samples, "sway")
        if sways and mean(sways) > 0.35:
            feedback.append(_ev("posture", "info",
                                "Noticeable side-to-side swaying. Plant your feet / settle into the chair.", 0.0))

    # --- gestures, fidgeting, self-touch ---
    gestures = _metric(body_samples, "gesture") if body_samples else []
    fidgets = _metric(body_samples, "fidget") if body_samples else []
    gesture_activity = round(mean(gestures), 3) if gestures else None
    fidget_rate = round(mean(fidgets), 3) if fidgets else None

    if gesture_activity is not None:
        if gesture_activity < 0.06:
            feedback.append(_ev("gestures", "info",
                                "Hands were mostly still or out of view. Natural gestures at chest "
                                "height help emphasise points — try raising your hands into frame.", 0.0))
        elif gesture_activity > 0.7:
            feedback.append(_ev("gestures", "info",
                                "Very animated hands. Gestures work best on key points — "
                                "let them rest between ideas.", 0.0))
        elif 0.15 <= gesture_activity <= 0.55:
            feedback.append(_ev("gestures", "positive", "Good use of hand gestures to support your words.", 0.0))

    if fidget_rate is not None and fidget_rate > 0.2:
        fidget_flags = [(s.get("body") or {}).get("fidget", 0) >= 0.4 for s in samples]
        first = _runs(fidget_flags, times, 2)
        at = first[0][0] if first else 0.0
        feedback.append(_ev("gestures", "warning",
                            f"Fidgeting detected {fidget_rate * 100:.0f}% of the time"
                            + (f" (first at {_fmt(at)})" if first else "")
                            + ". Rest your hands lightly together when not gesturing.", at))

    touch_times = [s.get("t", 0.0) for s in samples if (s.get("body") or {}).get("face_touch", 0)]
    face_touches = int(sum(_metric(samples, "face_touch")))
    if face_touches >= 2:
        feedback.append(_ev("gestures", "warning",
                            f"Touched your face {face_touches} times"
                            + (f" (first at {_fmt(touch_times[0])})" if touch_times else "")
                            + ". Face-touching reads as nervousness — keep hands below the chin.",
                            touch_times[0] if touch_times else 0.0))

    crossed = _metric(body_samples, "arms_crossed") if body_samples else []
    arms_crossed_ratio = round(mean(crossed), 3) if crossed else None
    if arms_crossed_ratio is not None and arms_crossed_ratio > 0.2:
        feedback.append(_ev("posture", "warning",
                            f"Arms crossed {arms_crossed_ratio * 100:.0f}% of the time — it reads as "
                            "closed-off. Keep an open stance.", 0.0))

    # --- expressions ---
    expr = Counter(str(s.get("expression", "neutral")) for s in present_samples)
    total_expr = sum(expr.values()) or 1
    distribution = {k: round(v / total_expr, 3) for k, v in expr.most_common()}
    smiles = _metric(samples, "smile")
    smile_ratio = round(mean(1.0 if v >= 0.4 else 0.0 for v in smiles), 3) if smiles else distribution.get("happy", 0.0)
    if distribution.get("stressed", 0) + distribution.get("confused", 0) > 0.35:
        feedback.append(_ev("body_language", "info",
                            "Your expression read as tense for much of the session. "
                            "Relax your brow and jaw; a slight smile at the start sets a warmer tone.", 0.0))
    elif smile_ratio >= 0.15:
        feedback.append(_ev("body_language", "positive", "Warm, friendly expression — you smiled naturally.", 0.0))

    # --- scores ---
    presence_rate = sum(present) / n
    expressiveness = min(smile_ratio / 0.25, 1.0) * 60 + (1 - distribution.get("stressed", 0)) * 40
    engagement = _clamp(
        attention * 0.45
        + eye_rate * 100 * 0.35
        + expressiveness * 0.10
        + presence_rate * 100 * 0.10
    )

    parts: list[tuple[float, float]] = [
        (eye_rate * 100 / 0.7 if eye_rate < 0.7 else 100.0, 0.30),
        (head_stability, 0.15),
        (presence_rate * 100, 0.10),
    ]
    if posture_score is not None:
        parts.append((posture_score, 0.20))
    if gesture_activity is not None:
        g = gesture_activity
        gesture_score = 100 - abs(g - 0.35) / 0.35 * 60 if g <= 0.7 else 50
        parts.append((_clamp(gesture_score), 0.10))
    nervous = 100.0
    if fidget_rate is not None:
        nervous -= min(fidget_rate * 120, 50)
    nervous -= min(face_touches * 8, 30)
    if arms_crossed_ratio is not None:
        nervous -= min(arms_crossed_ratio * 60, 30)
    parts.append((_clamp(nervous), 0.15))

    weight_total = sum(w for _, w in parts)
    body_score = _clamp(sum(v * w for v, w in parts) / weight_total)

    return BodyLanguageAnalysis(
        sample_count=n,
        eye_contact_rate=round(eye_rate, 3),
        avg_attention=round(attention, 1),
        head_stability=round(head_stability, 1),
        nod_count=nods,
        shake_count=shakes,
        posture_score=posture_score,
        gesture_activity=gesture_activity,
        fidget_rate=fidget_rate,
        face_touch_count=face_touches,
        arms_crossed_ratio=arms_crossed_ratio,
        looking_away_events=len(away_runs),
        out_of_frame_seconds=out_seconds,
        smile_ratio=smile_ratio,
        expression_distribution=distribution,
        engagement_score=round(engagement, 1),
        body_language_score=round(body_score, 1),
        feedback=feedback,
    )


def _ev(category: str, severity: str, message: str, t: float) -> dict:
    return {"category": category, "severity": severity, "message": message, "timestamp_offset": round(t, 1)}


def _clamp(v: float, lo: float = 0.0, hi: float = 100.0) -> float:
    return max(lo, min(hi, v))
