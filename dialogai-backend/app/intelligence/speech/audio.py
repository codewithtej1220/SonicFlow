"""
Audio decoding and speech detection, shared by the transcriber and prosody.

Speech regions come from a simple energy gate. They give the pauses, and the
timing of the words, because neither Wispr Flow nor Shruti returns word times.
"""
from pathlib import Path

import numpy as np

SR = 16000
FRAME = 640          # 40 ms
HOP = 320            # 20 ms

MIN_PAUSE_SECONDS = 0.6      # a shorter gap stays inside one region
MIN_REGION_SECONDS = 0.2     # clicks and breaths
MAX_REGION_SECONDS = 25.0    # Shruti reads at most 30 s at a time
PAD_SECONDS = 0.15           # keep quiet word edges


def decode_audio(path: Path) -> np.ndarray:
    """Any format ffmpeg reads (webm, mp4, ogg, wav, mp3) -> 16 kHz mono float32."""
    import av

    resampler = av.AudioResampler(format="s16", layout="mono", rate=SR)
    chunks: list[np.ndarray] = []
    try:
        with av.open(str(path), metadata_errors="ignore") as container:
            frames = container.decode(audio=0)
            while True:
                try:
                    frame = next(frames, None)
                except av.error.InvalidDataError:   # a broken packet, often the last one; keep what came before
                    continue
                if frame is not None:
                    frame.pts = None                # recordings can have timestamp gaps
                chunks.extend(f.to_ndarray().reshape(-1) for f in resampler.resample(frame))
                if frame is None:
                    break
    except av.error.FFmpegError as e:
        # Shown to the student, so no file paths or error codes.
        raise ValueError("the recording couldn't be read. Please record it again") from e
    if not chunks:
        return np.zeros(0, np.float32)
    return np.concatenate(chunks).astype(np.float32) / 32768.0


def frame_signal(audio: np.ndarray) -> np.ndarray:
    n = 1 + (audio.size - FRAME) // HOP
    idx = np.arange(FRAME)[None, :] + HOP * np.arange(n)[:, None]
    return audio[idx]


def frame_levels(frames: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """(level of each frame in dBFS, which frames are speech)."""
    db = 20 * np.log10(np.sqrt(np.mean(frames ** 2, axis=1) + 1e-12) + 1e-9)
    # Speech sits well above the noise floor. The floor is estimated from the quietest
    # frames, but capped relative to the loudest ones; otherwise a recording with no
    # silences would gate out its own speech.
    threshold = min(np.percentile(db, 15) + 10.0, np.percentile(db, 95) - 15.0)
    return db, db > max(threshold, -55.0)


def speech_regions(audio: np.ndarray) -> list[tuple[float, float]]:
    """(start, end) in seconds of each stretch of speech, split at pauses."""
    if audio.size < FRAME:
        return []
    db, voiced = frame_levels(frame_signal(audio))
    step = HOP / SR
    runs: list[list[int]] = []   # first and last speech frame of each region
    for i in np.flatnonzero(voiced):
        if runs and (i - runs[-1][1]) * step < MIN_PAUSE_SECONDS:
            runs[-1][1] = int(i)
        else:
            runs.append([int(i), int(i)])

    regions: list[tuple[float, float]] = []
    todo = [r for r in reversed(runs) if (r[1] - r[0] + 1) * step >= MIN_REGION_SECONDS]
    max_frames = int(MAX_REGION_SECONDS / step)
    while todo:
        first, last = todo.pop()
        if last - first > max_frames:
            # Too long to read in one go: cut at the quietest point of the middle half.
            lo = first + (last - first) // 4
            cut = lo + int(np.argmin(db[lo:last - (last - first) // 4]))
            todo += [[cut + 1, last], [first, cut]]
            continue
        start, end = first * step, (last + 1) * step
        regions.append((round(start, 2), round(end, 2)))
    return regions
