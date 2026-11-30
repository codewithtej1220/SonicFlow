"""
Speech analytics — operates on the text output of the transcriber.

No external calls. Pure text/timing analysis, fully unit-testable without
a model or database.

What it measures:
  - Fillers, hedges, repetitions (context-aware, see fillers.py)
  - Overall WPM, articulation rate (WPM excluding pauses), and a per-window
    pace timeline so we can say *when* the speaker rushed or dragged
  - Pauses between words (when word timings are available) or
    between segments (fallback)
  - Filler bursts: clusters of fillers in a short window, which usually mark
    the moments the speaker lost their thread
"""
import statistics
from collections import Counter

from app.intelligence.speech.fillers import _VOCAL_RE, detect_disfluencies
from app.intelligence.types import (
    FILLER_KINDS,
    FillerOccurrence,
    PaceWindow,
    PauseEvent,
    UnclearWord,
    SpeechAnalysis,
    TranscriptSegment,
)

# Kept for backwards compatibility with callers/tests that list the vocabulary.
FILLER_PATTERNS: list[str] = [
    "um", "uh", "hmm", "er", "ah",
    "like", "basically", "actually", "literally",
    "you know", "i mean", "kind of", "sort of", "right",
]

# Words-per-minute pace classification thresholds.
# Based on public-speaking research: 120-160 wpm is considered optimal.
WPM_SLOW_THRESHOLD = 110
WPM_FAST_THRESHOLD = 170

# A gap between consecutive segments larger than this (seconds) counts as a pause.
PAUSE_THRESHOLD_SECONDS = 1.5
# Between individual words, a shorter gap is already a noticeable pause.
WORD_PAUSE_THRESHOLD_SECONDS = 1.0

# Word probability below this (only some transcribers give one): shown greyed out as "unclear", not scored.
UNCLEAR_WORD_PROBABILITY = 0.6

PACE_WINDOW_SECONDS = 15.0
BURST_WINDOW_SECONDS = 10.0
BURST_MIN_FILLERS = 3


def analyse_speech(
    segments: list[TranscriptSegment],
    wpm_range: tuple[float, float] | None = None,
) -> SpeechAnalysis:
    """
    Full speech analysis pass over a list of transcript segments.

    Args:
        segments:  Ordered list from the transcriber (or test fixtures).
        wpm_range: Scenario-specific ideal pace; defaults to 110-170.

    Returns:
        SpeechAnalysis with filler detections, pace metrics, and pause events.
    """
    lo, hi = wpm_range or (WPM_SLOW_THRESHOLD, WPM_FAST_THRESHOLD)

    if not segments:
        return SpeechAnalysis(
            total_words=0,
            duration_seconds=0.0,
            words_per_minute=0.0,
            pace_label="normal",
            full_text="",
            ideal_wpm_range=(lo, hi),
        )

    full_text = " ".join(seg.text.strip() for seg in segments)
    words = full_text.split()
    total_words = len(words)
    duration = segments[-1].end - segments[0].start
    wpm = (total_words / duration * 60.0) if duration > 0 else 0.0

    word_times = _build_word_timestamp_map(words, segments)
    pauses = _detect_word_pauses(segments) if _has_word_timings(segments) else _detect_pauses(segments)

    unclear = _find_unclear_words(segments, word_times)
    unclear_pos = {u.position for u in unclear}
    # A misheard word must not count against the speaker. "um"/"uh" often score low but are still real.
    disfluencies = [
        o for o in detect_disfluencies(full_text, word_times)
        if o.kind == "vocal" or not unclear_pos & set(range(o.position, o.position + len(o.word.split())))
    ]
    fillers = [o for o in disfluencies if o.kind in FILLER_KINDS]
    hedges = [o for o in disfluencies if o.kind == "hedge"]
    repetitions = [o for o in disfluencies if o.kind == "repetition"]

    pause_time = sum(p.duration for p in pauses)
    speaking_time = max(duration - pause_time, 1e-6)
    articulation = total_words / speaking_time * 60.0 if duration > 0 else 0.0

    timeline = _pace_timeline(word_times, fillers, segments)
    variability = statistics.pstdev([w.wpm for w in timeline]) if len(timeline) >= 2 else 0.0

    return SpeechAnalysis(
        total_words=total_words,
        duration_seconds=duration,
        words_per_minute=round(wpm, 1),
        pace_label=_classify_pace(wpm, lo, hi),
        filler_occurrences=fillers,
        pauses=pauses,
        full_text=full_text,
        hedge_occurrences=hedges,
        repetition_occurrences=repetitions,
        pace_timeline=timeline,
        articulation_rate=round(articulation, 1),
        pace_variability=round(variability, 1),
        ideal_wpm_range=(lo, hi),
        unclear_words=unclear,
    )


def _find_unclear_words(segments: list[TranscriptSegment], word_times: dict[int, float]) -> list[UnclearWord]:
    """Words heard with low probability. Only where its word list lines up with the text."""
    out: list[UnclearWord] = []
    idx = 0
    for seg in segments:
        seg_words = seg.text.strip().split()
        if seg.words and len(seg.words) == len(seg_words):
            for k, w in enumerate(seg.words):
                is_vocal = _VOCAL_RE.match(seg_words[k].lower().strip(".,!?;:"))   # a quiet "um" is still a filler
                if w.probability is not None and w.probability < UNCLEAR_WORD_PROBABILITY and not is_vocal:
                    out.append(UnclearWord(word=seg_words[k], position=idx + k,
                                           timestamp=word_times.get(idx + k, w.start),
                                           probability=round(w.probability, 2)))
        idx += len(seg_words)
    return out


def _classify_pace(wpm: float, lo: float = WPM_SLOW_THRESHOLD, hi: float = WPM_FAST_THRESHOLD) -> str:
    if wpm < lo:
        return "slow"
    if wpm > hi:
        return "fast"
    return "normal"


def _detect_fillers(full_text: str, segments: list[TranscriptSegment]) -> list[FillerOccurrence]:
    """
    Find filler occurrences (vocal, verbal, vague) in the full transcript,
    annotated with timestamps mapped back from word positions.
    """
    word_times = _build_word_timestamp_map(full_text.split(), segments)
    return [o for o in detect_disfluencies(full_text, word_times) if o.kind in FILLER_KINDS]


def _has_word_timings(segments: list[TranscriptSegment]) -> bool:
    return any(seg.words for seg in segments)


def _build_word_timestamp_map(
    words: list[str], segments: list[TranscriptSegment]
) -> dict[int, float]:
    """
    Map each word index in the joined transcript to a timestamp.

    Uses per-word timings when they line up with the segment text;
    otherwise interpolates linearly across the segment by character offset,
    which is far closer than assigning every word the segment mid-point.
    """
    mapping: dict[int, float] = {}
    word_idx = 0
    for seg in segments:
        seg_words = seg.text.strip().split()
        if seg.words and len(seg.words) == len(seg_words):
            for w in seg.words:
                mapping[word_idx] = round(w.start, 2)
                word_idx += 1
            continue

        total_chars = sum(len(w) + 1 for w in seg_words) or 1
        span = max(seg.end - seg.start, 0.0)
        offset = 0
        for w in seg_words:
            mapping[word_idx] = round(seg.start + span * (offset / total_chars), 2)
            offset += len(w) + 1
            word_idx += 1
    return mapping


def _detect_pauses(segments: list[TranscriptSegment]) -> list[PauseEvent]:
    """
    A pause is a gap between consecutive segment end/start times that exceeds
    PAUSE_THRESHOLD_SECONDS.
    """
    pauses: list[PauseEvent] = []
    for i in range(len(segments) - 1):
        gap = segments[i + 1].start - segments[i].end
        if gap >= PAUSE_THRESHOLD_SECONDS:
            pauses.append(
                PauseEvent(
                    start=segments[i].end,
                    end=segments[i + 1].start,
                    duration=round(gap, 2),
                )
            )
    return pauses


def _detect_word_pauses(segments: list[TranscriptSegment]) -> list[PauseEvent]:
    """Pauses between individual words — catches mid-sentence hesitations too."""
    all_words = [w for seg in segments for w in seg.words]
    pauses: list[PauseEvent] = []
    for a, b in zip(all_words, all_words[1:]):
        gap = b.start - a.end
        if gap >= WORD_PAUSE_THRESHOLD_SECONDS:
            pauses.append(PauseEvent(start=round(a.end, 2), end=round(b.start, 2), duration=round(gap, 2)))
    return pauses


def _pace_timeline(
    word_times: dict[int, float],
    fillers: list[FillerOccurrence],
    segments: list[TranscriptSegment],
) -> list[PaceWindow]:
    """Words-per-minute in consecutive fixed windows across the session."""
    if not word_times:
        return []
    start = segments[0].start
    end = segments[-1].end
    windows: list[PaceWindow] = []
    t = start
    while t < end:
        w_end = min(t + PACE_WINDOW_SECONDS, end)
        span = w_end - t
        if span < 4.0 and windows:   # fold a tiny tail into the previous window
            break
        count = sum(1 for ts in word_times.values() if t <= ts < w_end)
        f_count = sum(1 for f in fillers if t <= f.timestamp < w_end)
        windows.append(PaceWindow(
            start=round(t, 1), end=round(w_end, 1),
            wpm=round(count / span * 60.0, 1) if span > 0 else 0.0,
            filler_count=f_count,
        ))
        t = w_end
    return windows


def find_filler_bursts(fillers: list[FillerOccurrence]) -> list[tuple[float, int, list[str]]]:
    """
    Return (start_time, count, words) for each cluster of >= BURST_MIN_FILLERS
    fillers inside BURST_WINDOW_SECONDS. Clusters don't overlap.
    """
    bursts: list[tuple[float, int, list[str]]] = []
    ordered = sorted(fillers, key=lambda f: f.timestamp)
    i = 0
    while i < len(ordered):
        j = i
        while j + 1 < len(ordered) and ordered[j + 1].timestamp - ordered[i].timestamp <= BURST_WINDOW_SECONDS:
            j += 1
        if j - i + 1 >= BURST_MIN_FILLERS:
            bursts.append((ordered[i].timestamp, j - i + 1, [f.word for f in ordered[i:j + 1]]))
            i = j + 1
        else:
            i += 1
    return bursts


def generate_speech_feedback(analysis: SpeechAnalysis) -> list[dict]:
    """
    Convert a SpeechAnalysis into a list of structured feedback events
    suitable for WebSocket delivery or FeedbackLog insertion.

    Returns:
        List of dicts with keys: category, severity, message, timestamp_offset.
    """
    events: list[dict] = []
    lo, hi = analysis.ideal_wpm_range

    # --- Overall pace ---
    if analysis.pace_label == "fast":
        events.append({
            "category": "speaking_pace",
            "severity": "warning",
            "message": f"Speaking too quickly — {analysis.words_per_minute:.0f} wpm. "
                       f"Aim for {lo:.0f}–{hi:.0f} wpm for this scenario.",
            "timestamp_offset": 0.0,
        })
    elif analysis.pace_label == "slow":
        events.append({
            "category": "speaking_pace",
            "severity": "warning",
            "message": f"Speaking slowly — {analysis.words_per_minute:.0f} wpm. "
                       f"A brisker pace ({lo:.0f}–{hi:.0f} wpm) will hold attention better.",
            "timestamp_offset": 0.0,
        })

    # --- Pace spikes: the specific moments the speaker rushed ---
    for w in analysis.pace_timeline:
        if w.wpm > hi + 30 and (w.end - w.start) >= 8:
            events.append({
                "category": "speaking_pace",
                "severity": "warning",
                "message": f"Rushed section: {w.wpm:.0f} wpm here. Slow down and land each point.",
                "timestamp_offset": w.start,
            })

    # --- Fillers — report the total, then each burst at its timestamp ---
    if analysis.filler_count >= 10:
        events.append({
            "category": "filler_words",
            "severity": "warning",
            "message": f"{analysis.filler_count} filler words detected "
                       f"({analysis.fillers_per_minute:.1f}/min). "
                       f"Most common: {_top_fillers(analysis)}. "
                       "Pause briefly instead of filling.",
            "timestamp_offset": 0.0,
        })
    elif analysis.filler_count >= 4:
        events.append({
            "category": "filler_words",
            "severity": "warning",
            "message": f"{analysis.filler_count} filler words. "
                       f"Watch for: {_top_fillers(analysis)}.",
            "timestamp_offset": 0.0,
        })

    for start, count, words in find_filler_bursts(analysis.filler_occurrences)[:6]:
        sample = ", ".join(f'"{w}"' for w in dict.fromkeys(words))
        events.append({
            "category": "filler_words",
            "severity": "warning",
            "message": f"Filler cluster: {count} fillers in a few seconds ({sample}). "
                       "This is where you lost your thread — pause and regroup instead.",
            "timestamp_offset": start,
        })

    # --- Hindi slips: the total, then each one at its timestamp ---
    if analysis.bridges:
        n = len(analysis.bridges)
        events.append({
            "category": "clarity",
            "severity": "warning",
            "message": f"You switched to Hindi {'once' if n == 1 else f'{n} times'} "
                       f"({analysis.hindi_share * 100:.0f}% of your words). This lowers your Clarity score.",
            "timestamp_offset": 0.0,
        })
        for b in analysis.bridges[:10]:
            quote = b.original if len(b.original) <= 120 else b.original[:117] + "…"
            events.append({
                "category": "clarity",
                "severity": "warning",
                "message": f"Switched to Hindi: “{quote}” Try this line in English.",
                "timestamp_offset": b.timestamp,
            })

    # --- Hedging language ---
    if len(analysis.hedge_occurrences) >= 4:
        top = Counter(h.word for h in analysis.hedge_occurrences).most_common(3)
        events.append({
            "category": "clarity",
            "severity": "info",
            "message": f"{len(analysis.hedge_occurrences)} hedging phrases "
                       f"({', '.join(f'“{w}”' for w, _ in top)}) soften your message. "
                       "State key points with conviction.",
            "timestamp_offset": analysis.hedge_occurrences[0].timestamp,
        })

    # --- Repetitions / stutters ---
    if len(analysis.repetition_occurrences) >= 3:
        events.append({
            "category": "clarity",
            "severity": "info",
            "message": f"{len(analysis.repetition_occurrences)} repeated words (e.g. "
                       f"“{analysis.repetition_occurrences[0].word} {analysis.repetition_occurrences[0].word}”). "
                       "Slowing slightly gives your brain time to catch up with your mouth.",
            "timestamp_offset": analysis.repetition_occurrences[0].timestamp,
        })

    # --- Long pauses ---
    long_pauses = [p for p in analysis.pauses if p.is_long]
    if long_pauses:
        avg = sum(p.duration for p in long_pauses) / len(long_pauses)
        events.append({
            "category": "speaking_pace",
            "severity": "info",
            "message": f"{len(long_pauses)} long pause(s) detected "
                       f"(average {avg:.1f}s). "
                       "Brief pauses are fine; very long ones break listener flow.",
            "timestamp_offset": long_pauses[0].start,
        })
        for p in sorted(long_pauses, key=lambda p: -p.duration)[:3]:
            if p.duration >= 4.0:
                events.append({
                    "category": "speaking_pace",
                    "severity": "info",
                    "message": f"{p.duration:.0f}s silence here. If you lost your place, "
                               "a bridging phrase ('Let me put it another way…') keeps the flow.",
                    "timestamp_offset": p.start,
                })

    # --- Prosody (voice) ---
    pr = analysis.prosody
    if pr is not None:
        if pr.is_monotone:
            events.append({
                "category": "voice",
                "severity": "warning",
                "message": f"Monotone delivery — pitch varied only {pr.pitch_variability_st:.1f} semitones. "
                           "Lift your voice on key words and drop it at the end of statements.",
                "timestamp_offset": 0.0,
            })
        elif pr.pitch_variability_st >= 3.5:
            events.append({
                "category": "voice",
                "severity": "positive",
                "message": "Expressive vocal variety — your pitch movement keeps listeners engaged.",
                "timestamp_offset": 0.0,
            })
        if pr.is_quiet:
            events.append({
                "category": "voice",
                "severity": "warning",
                "message": "Your voice was quiet. Project from your diaphragm or move closer to the mic.",
                "timestamp_offset": 0.0,
            })
        if pr.trailing_off_ratio >= 0.35:
            events.append({
                "category": "voice",
                "severity": "info",
                "message": f"Trailing off: {pr.trailing_off_ratio * 100:.0f}% of sentences faded in volume at the end. "
                           "Keep energy through the last word — that's where the meaning lands.",
                "timestamp_offset": 0.0,
            })

    if not any(e["severity"] == "warning" for e in events):
        events.append({
            "category": "general",
            "severity": "positive",
            "message": "Good pacing and minimal filler words — keep it up.",
            "timestamp_offset": 0.0,
        })

    return events


def _top_fillers(analysis: SpeechAnalysis, n: int = 3) -> str:
    counts = Counter(o.word for o in analysis.filler_occurrences)
    return ", ".join(f'"{w}" ×{c}' for w, c in counts.most_common(n))
