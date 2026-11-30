"""
Scenario profiles — what "good" looks like for each of the six practice
scenarios.

Each profile drives three things:
  1. Pace targets: a job interview and a keynote have different ideal speeds.
  2. Score weights: body language matters more on stage than in a status update.
  3. Content rubric: scenario-specific criteria (STAR for interviews,
     signposting for presentations, action items for meetings, ...) that the
     heuristic NLP pass checks for with phrase patterns and the GPT pass uses
     as its marking scheme.

The rubric patterns are intentionally simple regexes. They will miss some
phrasings, which is why the GPT pass (when an API key is configured) re-marks
the same criteria with real language understanding.
"""
import re
from dataclasses import dataclass, field


@dataclass(frozen=True)
class RubricCriterion:
    id: str
    label: str
    description: str
    patterns: tuple[str, ...]
    min_hits: int = 1          # hits needed for full credit
    tip: str = ""

    def compiled(self) -> list[re.Pattern]:
        return [re.compile(p, re.IGNORECASE) for p in self.patterns]


@dataclass(frozen=True)
class ScenarioProfile:
    key: str
    display_name: str
    goal: str
    wpm_range: tuple[float, float]
    target_duration: tuple[int, int]     # seconds (min, max) for a solid answer
    weights: dict[str, float]            # clarity/confidence/engagement/body/pace/content
    rubric: tuple[RubricCriterion, ...] = field(default_factory=tuple)
    filler_tolerance_per_min: float = 3.0


_NUM = r"\b\d+(\.\d+)?\s?(%|percent|x|times|k|million|thousand|hours|days|weeks)?\b"

PROFILES: dict[str, ScenarioProfile] = {
    "interview_simulation": ScenarioProfile(
        key="interview_simulation",
        display_name="Interview Simulation",
        goal="Answer with a clear, evidence-backed story that shows your own impact.",
        wpm_range=(120, 160),
        target_duration=(60, 180),
        weights={"clarity": 0.22, "confidence": 0.22, "engagement": 0.10,
                 "body": 0.14, "pace": 0.08, "content": 0.24},
        filler_tolerance_per_min=2.5,
        rubric=(
            RubricCriterion(
                "situation", "Situation / context",
                "Sets the scene: where, when, what was at stake.",
                (r"\b(when i was|at my (last|previous|current) (job|role|company|team)|"
                 r"the situation|we were (facing|dealing)|the (challenge|problem) was|background)\b",),
                tip="Open with one sentence of context: where you were and what was at stake.",
            ),
            RubricCriterion(
                "action", "Your actions",
                "Describes specific actions *you* took (first person, strong verbs).",
                (r"\bi (built|led|designed|implemented|decided|created|organi[sz]ed|developed|"
                 r"managed|wrote|launched|analy[sz]ed|proposed|negotiated|fixed|automated|drove|owned)\b",),
                min_hits=2,
                tip="Use 'I' + a strong verb for each step you personally owned.",
            ),
            RubricCriterion(
                "result", "Measurable result",
                "Ends with an outcome, ideally quantified.",
                (r"\b(as a result|which (led|resulted)|result(ed)? in|outcome|impact|"
                 r"improved|increased|reduced|saved|grew|cut)\b", _NUM),
                min_hits=2,
                tip="Close with the outcome and a number: time saved, % improved, users reached.",
            ),
            RubricCriterion(
                "reflection", "Reflection / learning",
                "Shows self-awareness: what you learned or would do differently.",
                (r"\b(i learned|lesson|next time|in hindsight|looking back|taught me|i realized)\b",),
                tip="Add one line on what you learned — interviewers listen for growth.",
            ),
        ),
    ),
    "presentation_practice": ScenarioProfile(
        key="presentation_practice",
        display_name="Presentation Practice",
        goal="Deliver a structured talk the audience can follow and remember.",
        wpm_range=(120, 160),
        target_duration=(120, 420),
        weights={"clarity": 0.24, "confidence": 0.18, "engagement": 0.14,
                 "body": 0.16, "pace": 0.10, "content": 0.18},
        rubric=(
            RubricCriterion(
                "agenda", "Clear opening & agenda",
                "Tells the audience what's coming.",
                (r"\b(today i('ll| will| want to| am going to)|agenda|we('ll| will) (cover|look at)|"
                 r"i('m| am) going to (talk|walk|cover|show)|in this (talk|presentation))\b",),
                tip="Start with a one-line roadmap: 'Today I'll cover three things…'.",
            ),
            RubricCriterion(
                "signposting", "Signposting",
                "Uses transitions so listeners know where they are.",
                (r"\b(first(ly)?|second(ly)?|third(ly)?|next|finally|moving on|let'?s (turn|move|look)|"
                 r"now that|the (first|second|last) (point|thing))\b",),
                min_hits=3,
                tip="Mark each section out loud: 'First…', 'Next…', 'Finally…'.",
            ),
            RubricCriterion(
                "evidence", "Evidence & examples",
                "Supports claims with examples, data, or stories.",
                (r"\b(for (example|instance)|such as|according to|data|research|study|survey|case)\b", _NUM),
                min_hits=2,
                tip="Back each key claim with one example or number.",
            ),
            RubricCriterion(
                "conclusion", "Strong close",
                "Summarises and ends with a takeaway or call to action.",
                (r"\b(in (conclusion|summary)|to (sum up|summari[sz]e|wrap up|conclude)|"
                 r"(key|main) takeaway|the bottom line|questions)\b",),
                tip="Close by restating your key message in one sentence.",
            ),
        ),
    ),
    "public_speaking": ScenarioProfile(
        key="public_speaking",
        display_name="Public Speaking",
        goal="Hold a room: hook them early, tell a story, land a memorable close.",
        wpm_range=(110, 150),
        target_duration=(90, 420),
        weights={"clarity": 0.18, "confidence": 0.20, "engagement": 0.16,
                 "body": 0.20, "pace": 0.12, "content": 0.14},
        rubric=(
            RubricCriterion(
                "hook", "Opening hook",
                "Grabs attention in the first lines (question, story, surprising fact).",
                (r"^\W*(imagine|what if|did you know|have you ever|picture this|"
                 r"how many of you|\d+|when i was|let me tell you|[^.?!]{0,120}\?)",),
                tip="Open with a question, a vivid image, or a surprising number — not 'Hi, my name is'.",
            ),
            RubricCriterion(
                "story", "Storytelling",
                "Uses a personal story or concrete scene.",
                (r"\b(i remember|one (day|time|morning|night)|years ago|story|"
                 r"last (year|week|summer)|when i was)\b",),
                tip="Tell one short story with a moment of tension — audiences remember stories.",
            ),
            RubricCriterion(
                "audience", "Audience focus",
                "Talks *to* the audience: 'you', rhetorical questions.",
                (r"\byou(r)?\b", r"\?"),
                min_hits=4,
                tip="Address the audience directly: 'you', 'imagine you…', rhetorical questions.",
            ),
            RubricCriterion(
                "close", "Memorable close / call to action",
                "Ends with a clear ask or line people will repeat.",
                (r"\b(i (challenge|invite|urge|encourage) you|remember (this|that)|"
                 r"so (today|tonight|next time)|let'?s|starting (today|now)|my ask)\b",),
                tip="End with one concrete ask: what should people do differently tomorrow?",
            ),
        ),
    ),
    "meeting_simulation": ScenarioProfile(
        key="meeting_simulation",
        display_name="Meeting Simulation",
        goal="Give a concise, structured update with clear asks and next steps.",
        wpm_range=(130, 170),
        target_duration=(60, 200),
        weights={"clarity": 0.28, "confidence": 0.18, "engagement": 0.10,
                 "body": 0.10, "pace": 0.10, "content": 0.24},
        filler_tolerance_per_min=2.5,
        rubric=(
            RubricCriterion(
                "progress", "Progress / done",
                "States what was completed.",
                (r"\b(done|completed|finished|shipped|delivered|launched|closed|merged|wrapped up)\b",),
                tip="Lead with what's done since last time.",
            ),
            RubricCriterion(
                "in_progress", "Current work",
                "States what is in flight and its status.",
                (r"\b(working on|in progress|currently|this week|on track|ongoing|halfway)\b",),
                tip="Say what you're working on and whether it's on track.",
            ),
            RubricCriterion(
                "blockers", "Risks & blockers",
                "Surfaces blockers or risks explicitly.",
                (r"\b(block(er|ed|ing)?|risk|issue|concern|depend(s|ency|encies)|waiting on|delay(ed)?|no blockers)\b",),
                tip="Name blockers explicitly — or say 'no blockers' so nobody has to ask.",
            ),
            RubricCriterion(
                "next_steps", "Next steps & asks",
                "Ends with owners, dates, or a clear ask.",
                (r"\b(next steps?|action items?|by (monday|tuesday|wednesday|thursday|friday|eod|end of)|"
                 r"i need|could you|can you|decision|deadline|next week|follow up)\b",),
                tip="Finish with next steps, owners, dates — and any decision you need from the group.",
            ),
        ),
    ),
    "group_discussion": ScenarioProfile(
        key="group_discussion",
        display_name="Group Discussion",
        goal="State a clear position, reason for it, and engage with others' views.",
        wpm_range=(120, 165),
        target_duration=(60, 240),
        weights={"clarity": 0.22, "confidence": 0.16, "engagement": 0.18,
                 "body": 0.12, "pace": 0.10, "content": 0.22},
        rubric=(
            RubricCriterion(
                "position", "Clear position",
                "States a view plainly.",
                (r"\b(i (believe|would argue|think that|strongly feel|recommend|propose)|"
                 r"my (view|position|take|opinion)|in my opinion|i('m| am) (for|against))\b",),
                tip="State your position in the first sentence: 'I'd argue that…'.",
            ),
            RubricCriterion(
                "reasoning", "Reasoning",
                "Gives reasons, not just opinions.",
                (r"\b(because|since|the reason|that'?s why|which means|therefore|for example)\b",),
                min_hits=2,
                tip="Back your view with 'because…' and one example.",
            ),
            RubricCriterion(
                "acknowledge", "Acknowledges others",
                "Builds on or responds to other viewpoints.",
                (r"\b(building on|i agree|good point|as \w+ (said|mentioned)|i see (your|the) point|"
                 r"to add to|you('re| are) right|fair point)\b",),
                tip="Reference what others said: 'Building on that point…'.",
            ),
            RubricCriterion(
                "counterpoint", "Balance & counterpoints",
                "Considers the other side.",
                (r"\b(however|on the other hand|that said|although|but i also|the downside|trade-?off)\b",),
                tip="Acknowledge one counter-argument — it makes your view more credible.",
            ),
            RubricCriterion(
                "invite", "Invites participation",
                "Hands the floor back with a question.",
                (r"\b(what do (you|others|we|you all) think|how do (you|others) see|would anyone|"
                 r"does anyone|curious (what|how)|any thoughts)\b",),
                tip="End by inviting others in: 'What do you all think?'.",
            ),
        ),
    ),
    "casual_conversation": ScenarioProfile(
        key="casual_conversation",
        display_name="Casual Conversation",
        goal="Keep a natural, warm flow — share, ask, and listen.",
        wpm_range=(120, 180),
        target_duration=(45, 300),
        weights={"clarity": 0.20, "confidence": 0.16, "engagement": 0.24,
                 "body": 0.14, "pace": 0.10, "content": 0.16},
        filler_tolerance_per_min=4.0,
        rubric=(
            RubricCriterion(
                "sharing", "Shares something personal",
                "Offers concrete details or a short story.",
                (r"\b(i remember|last (week|weekend|year|night)|my (friend|family|brother|sister|mom|dad|partner)|"
                 r"i (love|enjoy|tried|went|visited))\b",),
                tip="Share a specific detail — names, places, small moments make conversation stick.",
            ),
            RubricCriterion(
                "questions", "Asks open questions",
                "Keeps the conversation two-way.",
                (r"\b(what|how|why) (do|did|would|are|is|was) you\b", r"\byou\b[^.?!]*\?"),
                tip="Ask an open question ('What got you into…?') rather than a yes/no one.",
            ),
            RubricCriterion(
                "warmth", "Warmth & reactions",
                "Responds with interest and positive reactions.",
                (r"\b(that'?s (great|awesome|interesting|amazing|cool|funny)|i love that|"
                 r"tell me more|no way|really\?|sounds (fun|great))\b",),
                tip="React out loud — 'That's great!' — it signals you're listening.",
            ),
        ),
    ),
}

DEFAULT_PROFILE_KEY = "casual_conversation"


def get_profile(scenario_key: str | None) -> ScenarioProfile:
    """Look up a profile by scenario type value; falls back to casual conversation."""
    if scenario_key is None:
        return PROFILES[DEFAULT_PROFILE_KEY]
    key = getattr(scenario_key, "value", scenario_key)
    return PROFILES.get(str(key), PROFILES[DEFAULT_PROFILE_KEY])
