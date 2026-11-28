"""
Speech-to-text via faster-whisper (local CPU inference, no API cost or
network call needed). The model is downloaded once on first use and cached
to `~/.cache/huggingface/hub`.

Model selection:
  - "tiny"  — fastest, ~39 MB, good enough for filler-word / WPM analysis
  - "base"  — better accuracy, ~74 MB, recommended for production
  - "small" — noticeably better for accented speech, ~244 MB

The model name is read from settings so it can be changed per environment
without a code change (e.g. use "tiny" in CI, "base" in production).
"""
import logging
import uuid
from pathlib import Path

from faster_whisper import WhisperModel

from app.config import settings
from app.intelligence.types import TranscriptSegment, WordTiming

log = logging.getLogger(__name__)

_DISFLUENT_PROMPT = (
    "Umm, so, uh, let me think, like, hmm... Okay, I I mean, you know, "
    "it's, uh, basically like this."
)

# Module-level singleton — loaded once, reused across requests.
_model: WhisperModel | None = None


def _get_model() -> WhisperModel:
    global _model
    if _model is None:
        # Set WHISPER_MODEL in .env ("tiny" for speed, "small" for accuracy).
        model_name = settings.WHISPER_MODEL
        log.info("Loading Whisper model '%s' (first-call load, may take a few seconds)…", model_name)
        _model = WhisperModel(model_name, device="cpu", compute_type="int8")
        log.info("Whisper model loaded.")
    return _model


def is_likely_hallucination(
    avg_logprob: float,
    no_speech_prob: float,
    word_probs: list[float],
    n_words: int,
    duration: float,
) -> bool:
    """
    Whisper invents phrases ("Thank you very much.", "Thanks for watching!")
    over trailing silence or noise. Those segments show several weak signals
    at once; a genuinely spoken phrase rarely shows more than one. Drop a
    segment when at least two of these hold.
    """
    mean_word_prob = sum(word_probs) / len(word_probs) if word_probs else 1.0
    signals = [
        avg_logprob < -0.9,
        no_speech_prob > 0.3,
        mean_word_prob < 0.45,
        duration > 0 and n_words / duration > 7.0,   # faster than humanly possible
    ]
    return sum(signals) >= 2


def transcribe_audio_file(audio_path: Path) -> list[TranscriptSegment]:
    """
    Transcribe an audio file and return a list of timestamped segments.

    Accepts any format faster-whisper / ffmpeg can decode: wav, mp3, ogg, m4a, webm.

    Args:
        audio_path: Path to the audio file on disk.

    Returns:
        List of TranscriptSegment ordered by start time.

    Raises:
        FileNotFoundError: if audio_path doesn't exist.
        RuntimeError: if Whisper encounters an unrecoverable error.
    """
    if not audio_path.exists():
        raise FileNotFoundError(f"Audio file not found: {audio_path}")

    model = _get_model()
    log.info("Transcribing %s", audio_path.name)

    segments_raw, info = model.transcribe(
        str(audio_path),
        beam_size=5,
        word_timestamps=True,    # enables per-word timing for filler detection
        vad_filter=True,         # skip non-speech regions
        vad_parameters={"min_silence_duration_ms": 500},
        # Whisper is trained on cleaned-up captions and silently drops "um",
        # "uh", and repeats. Priming it with a disfluent prompt makes it
        # transcribe them verbatim, which filler analysis depends on.
        initial_prompt=_DISFLUENT_PROMPT,
        condition_on_previous_text=False,
    )

    log.info(
        "Detected language '%s' (confidence %.2f). Transcribing…",
        info.language,
        info.language_probability,
    )

    segments: list[TranscriptSegment] = []
    for seg in segments_raw:
        if is_likely_hallucination(
            avg_logprob=seg.avg_logprob,
            no_speech_prob=seg.no_speech_prob,
            word_probs=[w.probability for w in (seg.words or [])],
            n_words=len(seg.text.split()),
            duration=seg.end - seg.start,
        ):
            log.info("Dropping likely hallucinated segment: %r", seg.text)
            continue
        # `segments_raw` is a generator — consume lazily
        words = [
            WordTiming(word=w.word.strip(), start=w.start, end=w.end, probability=w.probability)
            for w in (seg.words or [])
            if w.word.strip()
        ]
        segments.append(
            TranscriptSegment(
                text=seg.text.strip(),
                start=seg.start,
                end=seg.end,
                confidence=seg.avg_logprob,   # log-prob; negative, higher=better
                words=words,
            )
        )

    log.info("Transcription complete: %d segments", len(segments))
    return segments


def save_upload_to_temp(audio_bytes: bytes, suffix: str = ".wav") -> Path:
    """
    Write raw audio bytes to a unique temp file and return the path.
    Caller is responsible for cleanup (or use as a context manager target).
    """
    import tempfile
    tmp = Path(tempfile.gettempdir()) / f"dialogai_{uuid.uuid4().hex}{suffix}"
    tmp.write_bytes(audio_bytes)
    return tmp
