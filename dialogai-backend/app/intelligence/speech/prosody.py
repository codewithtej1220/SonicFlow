"""
Prosody (voice) analysis from the raw audio signal.

Text alone can't tell a monotone reader from an engaging speaker. This module
decodes the recording (via faster-whisper's bundled PyAV decoder, so no extra
dependency) and measures:

  - Pitch variability: std-dev of the fundamental frequency in semitones.
    < ~2 st reads as monotone; 3-6 st is lively conversational speech.
  - Volume level and stability (frame RMS in dBFS).
  - Trailing off: utterances whose last half-second drops > 6 dB below the
    utterance's own average — a classic low-confidence pattern.
  - Speech ratio: share of the recording that is voiced.

Pitch uses a plain autocorrelation estimator per 40 ms frame. It is not as
robust as YIN/pYIN, but with an energy gate and a 75-400 Hz search band it is
stable enough for session-level statistics, which is all we report.
"""
import logging
from pathlib import Path

import numpy as np

from app.intelligence.types import ProsodyAnalysis, TranscriptSegment

log = logging.getLogger(__name__)

SR = 16000
FRAME = 640          # 40 ms
HOP = 320            # 20 ms
F0_MIN, F0_MAX = 75.0, 400.0
MONOTONE_ST = 2.0
QUIET_DBFS = -38.0


def analyse_prosody(
    audio_path: Path,
    segments: list[TranscriptSegment] | None = None,
) -> ProsodyAnalysis | None:
    """Return ProsodyAnalysis, or None if the audio can't be decoded/analysed."""
    try:
        from faster_whisper.audio import decode_audio
        audio = decode_audio(str(audio_path), sampling_rate=SR)
    except Exception as e:  # noqa: BLE001
        log.warning("Prosody: could not decode audio (%s)", e)
        return None
    try:
        return analyse_signal(np.asarray(audio, dtype=np.float32), segments)
    except Exception:  # noqa: BLE001
        log.exception("Prosody analysis failed")
        return None


def analyse_signal(
    audio: np.ndarray,
    segments: list[TranscriptSegment] | None = None,
) -> ProsodyAnalysis | None:
    if audio.size < FRAME * 10:
        return None

    frames = _frame(audio)
    rms = np.sqrt(np.mean(frames ** 2, axis=1) + 1e-12)
    db = 20 * np.log10(rms + 1e-9)

    # Energy gate: voiced frames sit well above the noise floor. The floor is
    # estimated from the quietest frames, but capped relative to the loudest
    # ones — otherwise a recording with no silences would gate out its own speech.
    threshold = min(np.percentile(db, 15) + 10.0, np.percentile(db, 95) - 15.0)
    voiced = db > max(threshold, -55.0)
    if voiced.sum() < 25:
        return None

    pitches = _pitch_track(frames[voiced])
    pitches = pitches[(pitches >= F0_MIN) & (pitches <= F0_MAX)]

    if pitches.size >= 20:
        # Drop octave-jump outliers relative to the median.
        med = float(np.median(pitches))
        pitches = pitches[(pitches > med / 1.8) & (pitches < med * 1.8)]
        st = 12 * np.log2(pitches / med)
        pitch_std = float(np.std(st))
        pitch_range = float(np.percentile(st, 90) - np.percentile(st, 10))
    else:
        med, pitch_std, pitch_range = 0.0, 0.0, 0.0

    voiced_db = db[voiced]
    vol_mean = float(np.mean(voiced_db))
    vol_std = float(np.std(voiced_db))

    trailing = _trailing_off_ratio(db, voiced, segments)
    speech_ratio = float(voiced.mean())

    has_pitch = pitches.size >= 20
    monotone = has_pitch and pitch_std < MONOTONE_ST
    quiet = vol_mean < QUIET_DBFS

    # Expressiveness: reward pitch variety (peaks ~5 st) and some volume
    # dynamics, penalise trailing off and very quiet delivery.
    pitch_component = min(pitch_std / 5.0, 1.0) * 60 if has_pitch else 30
    volume_component = min(vol_std / 6.0, 1.0) * 25
    expressiveness = pitch_component + volume_component + 15
    expressiveness -= trailing * 20
    if quiet:
        expressiveness -= 10

    return ProsodyAnalysis(
        pitch_median_hz=round(med, 1),
        pitch_variability_st=round(pitch_std, 2),
        pitch_range_st=round(pitch_range, 2),
        volume_mean_db=round(vol_mean, 1),
        volume_variability_db=round(vol_std, 1),
        trailing_off_ratio=round(trailing, 2),
        speech_ratio=round(speech_ratio, 2),
        is_monotone=bool(monotone),
        is_quiet=bool(quiet),
        expressiveness_score=round(float(np.clip(expressiveness, 0, 100)), 1),
    )


def _frame(audio: np.ndarray) -> np.ndarray:
    n = 1 + (audio.size - FRAME) // HOP
    idx = np.arange(FRAME)[None, :] + HOP * np.arange(n)[:, None]
    return audio[idx]


def _pitch_track(frames: np.ndarray) -> np.ndarray:
    """Autocorrelation pitch estimate per frame (vectorised via FFT)."""
    win = frames * np.hanning(FRAME)[None, :]
    win = win - win.mean(axis=1, keepdims=True)
    n_fft = 2 * FRAME
    spec = np.fft.rfft(win, n=n_fft, axis=1)
    ac = np.fft.irfft(np.abs(spec) ** 2, n=n_fft, axis=1)[:, :FRAME]
    ac0 = ac[:, :1] + 1e-12
    ac = ac / ac0

    lag_min = int(SR / F0_MAX)
    lag_max = int(SR / F0_MIN)
    band = ac[:, lag_min:lag_max]
    best = np.argmax(band, axis=1)
    strength = band[np.arange(band.shape[0]), best]
    lags = best + lag_min
    f0 = SR / lags.astype(np.float64)
    # Weak periodicity = unvoiced/noisy frame.
    f0[strength < 0.35] = 0.0
    return f0


def _trailing_off_ratio(
    db: np.ndarray,
    voiced: np.ndarray,
    segments: list[TranscriptSegment] | None,
) -> float:
    if not segments:
        return 0.0
    frames_per_sec = SR / HOP
    checked = trailing = 0
    for seg in segments:
        if seg.end - seg.start < 1.5:
            continue
        a = int(seg.start * frames_per_sec)
        b = min(int(seg.end * frames_per_sec), db.size)
        tail_start = max(a, b - int(0.5 * frames_per_sec))
        body = db[a:tail_start][voiced[a:tail_start]]
        tail = db[tail_start:b][voiced[tail_start:b]]
        if body.size < 10 or tail.size < 3:
            continue
        checked += 1
        if float(np.mean(body)) - float(np.mean(tail)) > 6.0:
            trailing += 1
    return trailing / checked if checked else 0.0
