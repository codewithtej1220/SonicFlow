"""
Speech-to-text that never translates.

  1. Wispr Flow (preferred): its desktop app types the talk into the practice
     page, and the text is uploaded with the recording.
  2. Shruti (built-in backup): reads the recording when that text is missing or
     clearly incomplete. It writes Hindi in Devanagari and English in Latin
     letters, so a switch to Hindi stays visible to the analysis.

Both give text only, so timing comes from the pauses in the recording. Neither
says how sure it is of a word, so no words are marked unclear.
"""
import logging
import multiprocessing
import os
import re
import uuid
from concurrent.futures import ProcessPoolExecutor
from concurrent.futures.process import BrokenProcessPool
from pathlib import Path
from threading import Lock

import numpy as np

from app.config import settings
from app.intelligence.speech.audio import PAD_SECONDS, SR, decode_audio, speech_regions
from app.intelligence.types import TranscriptSegment

log = logging.getLogger(__name__)

# Wispr Flow's text is trusted when it fits the time actually spent speaking.
# shortcut: half a fast talk can still pass, compare with Shruti's text if that shows up
MIN_WISPR_WORDS = 5
WISPR_WORDS_PER_MINUTE = (60.0, 320.0)

# Shruti writes no punctuation. A pause this long ends a sentence, a shorter one is a comma.
SENTENCE_PAUSE_SECONDS = 0.75

# Shruti can get stuck on a word or phrase, on a hum for example ("आई" 51 times). That would invent
# words and Hindi slips. Nobody says the same thing 5 times in a row, but people do stutter 2 to 4 times.
_LOOP = re.compile(r"(?<!\S)((?:\S+\s+){0,7}?\S+)(?:\s+\1(?!\S)){4,}")

# Loading the model holds Python's global lock (10 seconds to over 2 minutes when
# measured), which froze every request. So Shruti runs in a process of its own.
_pool: ProcessPoolExecutor | None = None
_pool_lock = Lock()
_shruti = None   # only ever set inside that process


def _load_shruti():
    global _shruti
    if _shruti is None:
        from shruti_onnx import DEFAULT_REPO, Shruti

        # The Docker image ships the model. Elsewhere it downloads once, on first use.
        model = settings.SHRUTI_MODEL_DIR if os.path.isdir(settings.SHRUTI_MODEL_DIR) else DEFAULT_REPO
        _shruti = Shruti.load("hi", model=model, threads=4)
    return _shruti


def _transcribe_clips(clips: list[np.ndarray]) -> list[str]:
    """Runs in Shruti's process. An empty list just loads the model."""
    model = _load_shruti()
    # The language is detected for each clip, and it never limits the script, so nothing is translated.
    return [model.transcribe(clip)["text"].strip() for clip in clips]


def collapse_loops(text: str) -> str:
    """Keep one copy of anything repeated 5 or more times in a row, and everything after it."""
    return _LOOP.sub(r"\1", text)


def _get_pool() -> ProcessPoolExecutor:
    global _pool
    with _pool_lock:
        if _pool is None:
            _pool = ProcessPoolExecutor(max_workers=1, mp_context=multiprocessing.get_context("spawn"))
        return _pool


def warm_up() -> None:
    """Start loading Shruti in the background, so the first recording doesn't wait for it."""
    if os.path.isdir(settings.SHRUTI_MODEL_DIR):
        _get_pool().submit(_transcribe_clips, [])


def _run_shruti(clips: list[np.ndarray]) -> list[str]:
    global _pool
    for attempt in (1, 2):
        pool = _get_pool()
        try:
            return pool.submit(_transcribe_clips, clips).result()
        except BrokenProcessPool:   # the process was killed, for example when memory ran out
            log.warning("Shruti's process stopped (attempt %d of 2)", attempt)
            with _pool_lock:
                if _pool is pool:
                    _pool = None
    raise RuntimeError("Shruti stopped unexpectedly, possibly because the computer running SonicFlow is low on memory. Please record again")


def is_wispr_usable(text: str, regions: list[tuple[float, float]]) -> bool:
    """False when the text is missing, cut short, or far too long for this recording."""
    words = len(text.split())
    minutes = sum(end - start for start, end in regions) / 60.0
    if words < MIN_WISPR_WORDS or minutes <= 0:
        return False
    lo, hi = WISPR_WORDS_PER_MINUTE
    return lo <= words / minutes <= hi


def spread_text(text: str, regions: list[tuple[float, float]]) -> list[TranscriptSegment]:
    """Share the words out over the speech regions by length. Joining the segments gives every word back."""
    words = text.split()
    total = sum(end - start for start, end in regions)
    segments: list[TranscriptSegment] = []
    used, spoken = 0, 0.0
    for k, (start, end) in enumerate(regions):
        spoken += end - start
        upto = len(words) if k == len(regions) - 1 else round(len(words) * spoken / total)
        if upto > used:
            segments.append(TranscriptSegment(text=" ".join(words[used:upto]), start=start, end=end))
            used = upto
    return segments


def _read_with_shruti(audio: np.ndarray, regions: list[tuple[float, float]]) -> list[TranscriptSegment]:
    if not regions:
        return []
    clips = [audio[max(0, int((start - PAD_SECONDS) * SR)):int((end + PAD_SECONDS) * SR)] for start, end in regions]
    return add_punctuation([
        TranscriptSegment(text=collapse_loops(text), start=start, end=end)
        for text, (start, end) in zip(_run_shruti(clips), regions) if text
    ])


def add_punctuation(segments: list[TranscriptSegment]) -> list[TranscriptSegment]:
    """Commas, full stops and capitals from the pauses; filler and sentence checks rely on them."""
    new_sentence = True
    for k, seg in enumerate(segments):
        text = re.sub(r"\bi\b(?=$|\s|'(?:m|d|ll|ve)\b)", "I", seg.text)
        if new_sentence:
            text = text[0].upper() + text[1:]
        is_last = k == len(segments) - 1
        new_sentence = is_last or segments[k + 1].start - seg.end >= SENTENCE_PAUSE_SECONDS
        end = "," if not new_sentence else "।" if "ऀ" <= text[-1] <= "ॿ" else "."
        seg.text = text + end
    return segments


def transcribe_audio_file(audio_path: Path, wispr_text: str = "") -> tuple[list[TranscriptSegment], str]:
    """
    Return (timestamped segments in order, "wispr" or "shruti").

    Raises:
        FileNotFoundError: if audio_path doesn't exist.
    """
    if not audio_path.exists():
        raise FileNotFoundError(f"Audio file not found: {audio_path}")

    audio = decode_audio(audio_path)
    regions = speech_regions(audio)
    if is_wispr_usable(wispr_text, regions):
        segments, source = spread_text(wispr_text, regions), "wispr"
    else:
        segments, source = _read_with_shruti(audio, regions), "shruti"
    log.info("Transcribed %s with %s: %d segments", audio_path.name, source, len(segments))
    return segments, source


def save_upload_to_temp(audio_bytes: bytes, suffix: str = ".wav") -> Path:
    """
    Write raw audio bytes to a unique temp file and return the path.
    Caller is responsible for cleanup (or use as a context manager target).
    """
    import tempfile
    tmp = Path(tempfile.gettempdir()) / f"sonicflow_{uuid.uuid4().hex}{suffix}"
    tmp.write_bytes(audio_bytes)
    return tmp
