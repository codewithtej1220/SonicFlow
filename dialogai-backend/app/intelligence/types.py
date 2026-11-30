"""
Shared dataclasses used as inputs/outputs between intelligence modules.
Keeping types here (not in models/) avoids circular imports and makes the
pipeline easy to test independently of the DB.
"""
from dataclasses import asdict, dataclass, field


@dataclass
class WordTiming:
    """One word with its own start/end time, for transcribers that give them."""
    word: str
    start: float
    end: float
    probability: float | None = None


@dataclass
class TranscriptSegment:
    """One time-stamped stretch of speech."""
    text: str
    start: float   # seconds from session start
    end: float
    confidence: float | None = None
    words: list[WordTiming] = field(default_factory=list)


# Filler "kinds" — kept as plain strings so they serialise straight to JSON.
#   vocal      — non-words: um, uh, er, hmm
#   verbal     — real words used as filler: like, you know, basically, I mean
#   vague      — trailing vagueness: and stuff, or something, whatever
#   hedge      — softeners that undercut confidence: I guess, maybe, kind of
#   repetition — stutter-style repeats: "I I", "the the"
FILLER_KINDS = ("vocal", "verbal", "vague")
DISFLUENCY_KINDS = ("hedge", "repetition")


@dataclass
class FillerOccurrence:
    word: str
    position: int   # word index in the full transcript
    timestamp: float
    kind: str = "verbal"


@dataclass
class UnclearWord:
    """A word the transcriber wasn't sure it heard right (low word probability)."""
    word: str
    position: int   # word index in the full transcript
    timestamp: float
    probability: float


@dataclass
class Bridge:
    """A sentence spoken in Hindi or Hinglish, with an English version to practise."""
    original: str
    kind: str                     # "mixed" (Hinglish) | "hindi"
    hints: dict[str, str] = field(default_factory=dict)   # Hindi word -> English hint
    english: str | None = None    # set only when the optional LLM is on
    hindi_words: int = 0          # how many of its words are Hindi
    timestamp: float = 0.0


@dataclass
class PauseEvent:
    start: float
    end: float
    duration: float

    @property
    def is_long(self) -> bool:
        return self.duration >= 2.0  # 2 s threshold, configurable in future


@dataclass
class PaceWindow:
    """Words-per-minute measured over one fixed window of the session."""
    start: float
    end: float
    wpm: float
    filler_count: int = 0


@dataclass
class ProsodyAnalysis:
    """Voice features extracted from the raw audio signal."""
    pitch_median_hz: float
    pitch_variability_st: float      # std-dev of pitch in semitones
    pitch_range_st: float            # p90 - p10 in semitones
    volume_mean_db: float            # mean frame RMS in dBFS (voiced frames)
    volume_variability_db: float
    trailing_off_ratio: float        # share of utterances whose ending drops >6 dB
    speech_ratio: float              # voiced time / total time
    is_monotone: bool
    is_quiet: bool
    expressiveness_score: float      # 0-100


@dataclass
class SpeechAnalysis:
    """Output of the speech intelligence pipeline for one session."""
    total_words: int
    duration_seconds: float
    words_per_minute: float
    pace_label: str          # "slow" | "normal" | "fast"
    filler_occurrences: list[FillerOccurrence] = field(default_factory=list)
    pauses: list[PauseEvent] = field(default_factory=list)
    full_text: str = ""
    hedge_occurrences: list[FillerOccurrence] = field(default_factory=list)
    repetition_occurrences: list[FillerOccurrence] = field(default_factory=list)
    pace_timeline: list[PaceWindow] = field(default_factory=list)
    articulation_rate: float = 0.0      # wpm excluding pauses
    pace_variability: float = 0.0       # std-dev of windowed wpm
    ideal_wpm_range: tuple[float, float] = (110.0, 170.0)
    unclear_words: list[UnclearWord] = field(default_factory=list)
    bridges: list[Bridge] = field(default_factory=list)
    prosody: ProsodyAnalysis | None = None

    @property
    def filler_count(self) -> int:
        return len(self.filler_occurrences)

    @property
    def fillers_per_minute(self) -> float:
        if self.duration_seconds <= 0:
            return 0.0
        return round(self.filler_count / (self.duration_seconds / 60.0), 2)

    @property
    def slips_per_minute(self) -> float:
        if self.duration_seconds <= 0:
            return 0.0
        return round(len(self.bridges) / (self.duration_seconds / 60.0), 2)

    @property
    def hindi_share(self) -> float:
        """Share of all the words that are Hindi, 0-1."""
        return round(sum(b.hindi_words for b in self.bridges) / self.total_words, 3) if self.total_words else 0.0

    def filler_breakdown(self) -> dict[str, int]:
        from collections import Counter
        return dict(Counter(o.word for o in self.filler_occurrences).most_common())


@dataclass
class BodyLanguageAnalysis:
    """Aggregated non-verbal signals from the browser CV pipeline."""
    sample_count: int
    eye_contact_rate: float          # 0-1
    avg_attention: float             # 0-100
    head_stability: float            # 0-100 (100 = calm, purposeful head movement)
    nod_count: int
    shake_count: int
    posture_score: float | None      # 0-100, None when body not visible
    gesture_activity: float | None   # 0-1 share of samples with purposeful hand movement
    fidget_rate: float | None        # 0-1 share of samples with fidgeting
    face_touch_count: int
    arms_crossed_ratio: float | None
    looking_away_events: int
    out_of_frame_seconds: float
    smile_ratio: float
    expression_distribution: dict[str, float] = field(default_factory=dict)
    engagement_score: float = 50.0
    body_language_score: float = 50.0
    feedback: list[dict] = field(default_factory=list)

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass
class RubricItem:
    id: str
    label: str
    score: float          # 0-100
    feedback: str
    evidence: str = ""


@dataclass
class Rewrite:
    original: str
    improved: str
    why: str
    timestamp: float | None = None


@dataclass
class NLPAnalysis:
    """Output of the NLP intelligence pipeline for one session."""
    clarity_score: float          # 0-100
    knowledge_gap_notes: list[str] = field(default_factory=list)
    suggestions: list[str] = field(default_factory=list)
    topic_keywords: list[str] = field(default_factory=list)
    content_score: float | None = None
    rubric: list[RubricItem] = field(default_factory=list)
    rewrites: list[Rewrite] = field(default_factory=list)
    drills: list[str] = field(default_factory=list)
    coach_summary: str = ""
    source: str = "heuristic"     # "heuristic" | "gpt"


@dataclass
class SessionScores:
    """Final aggregate scores written to communication_scores table."""
    clarity_score: float
    confidence_score: float
    engagement_score: float
    overall_score: float
    filler_word_count: int
    words_per_minute: float
    body_language_score: float | None = None
    content_score: float | None = None
    pace_score: float | None = None
