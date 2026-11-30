# SonicFlow

**Codebase name**: DialogAI

A voice-first speaking coach for students in India practising seminars, presentations, interviews and YouTube intros. English first, Hindi supported.

## Quick Start

```bash
docker compose up --build
```

Then open http://localhost:3000.

**No API keys needed.** The first build downloads every package and the Whisper speech model, so allow 15-40 minutes depending on your connection. Later starts take seconds. `OPENAI_API_KEY` is optional and only adds AI wording on top (see [Runs without keys](#runs-without-keys)).

## What It Does

1. **Set up by voice.** Say "Seminar on solar energy on Friday, five minutes" (or "Friday ko mera seminar hai, solar energy pe") and the app fills in the goal, topic, length and date, then reads it back.
2. **Practise.** The browser records your run. Live, it counts fillers and watches eye contact through the webcam.
3. **Said vs meant.** Whisper writes down what you said, fillers included. SonicFlow corrects that transcript to show what you meant, then marks, counts and lists every filler, removed word and change. You can edit the corrected version by typing or with Wispr Flow. The gap between the two is your score to beat.
4. **One fix.** Instead of a wall of tips, you get the single biggest thing to change, in English or Hindi, and a sentence to say again.
5. **Track progress.** Fillers per minute, pace and the said-vs-meant gap for every attempt, plus badges.

### What the coach checks

| Check | How |
| --- | --- |
| Fillers | "um", "like", "basically", plus Indian English and Hinglish ones: "matlab", "what to say", "kya bolun", a trailing "na" |
| Unclear words | Words Whisper heard with under 60% confidence are greyed out and never counted against you |
| Hindi slips (bridges) | Sentences in Hindi or Hinglish are picked out with English word hints, and a full English version when a key is set |
| Pace | Words per minute against the scenario's range (120-160 for presentations) |
| Structure | Did you say your points up front, and did you sum up at the end? |
| Eye contact | MediaPipe face tracking in the browser |

**Badges:** Filler Fighter (under 3 fillers a minute), Steady Pace (120-160 words a minute), Eye Contact Ace (70% or more), Comeback (30% fewer fillers than your last attempt).

## How Wispr Flow Is Used

Wispr Flow is desktop dictation that types clean text into whatever box is focused. SonicFlow uses it in two places:

- **Setup:** dictate the setup sentence with Wispr Flow into the setup box.
- **Said vs meant:** after a run, the "What you meant" box already holds a corrected version of your talk. Use Wispr Flow to change or re-say any part of it, then compare it with what you said.

Wispr Flow needs no API key, so this works out of the box.

## Runs Without Keys

| Part | With no keys | With `OPENAI_API_KEY` |
| --- | --- | --- |
| Transcription | Local faster-whisper (CPU) | Same |
| Setup parsing | Rules (English and Hindi words for numbers and days) | Same |
| Fillers, pace, structure, badges | Rules | Same |
| One fix | Templates picked from your numbers | Same, plus an AI coaching pass on the full report |
| "What you meant" text | Fillers, repeats, a/an, capitals and basic punctuation corrected by rules | Adds wider grammar, misheard words and Hindi parts in English |
| Bridges (Hindi slips) | Detected, with English word hints | Adds a full English sentence |
| Data | SQLite in a Docker volume | Same |

Without a key the API reports `"OPENAI_API_KEY not set: using basic mode"` so the UI can say so.

## Architecture

```
Browser (Next.js)                         Backend (FastAPI)
 - mic + webcam recording                  - faster-whisper transcription
 - live filler count, eye contact  ──────▶ - fillers, unclear words, bridges, pace
 - Wispr Flow types into text boxes        - said vs meant (difflib)
                                           - one fix, badges, progress
                                           - SQLite (or Postgres via DATABASE_URL)
```

Key backend code:

- `dialogai-backend/app/intelligence/nlp/setup_parser.py`: voice setup sentence to fields
- `dialogai-backend/app/intelligence/speech/said_vs_meant.py`: marks every change between said and meant
- `dialogai-backend/app/intelligence/nlp/corrector.py`: corrects the transcript (rules, or AI with a key)
- `dialogai-backend/app/intelligence/speech/fillers.py`: context-aware filler detection
- `dialogai-backend/app/intelligence/speech/bridges.py`: Hindi and Hinglish detection
- `dialogai-backend/app/intelligence/nlp/coach_card.py`: one fix, structure and badges
- `dialogai-backend/app/api/routes/coach.py`: the coach endpoints below

### Coach API

| Endpoint | What it returns |
| --- | --- |
| `POST /setup/parse` | Goal, topic, minutes, date and a read-back line from one sentence (no login) |
| `GET /coach/corrected/{session_id}` | The session's transcript, corrected, and whether rules or AI did it |
| `POST /coach/said-vs-meant/{session_id}` | Gap percent and both texts with every change marked; saves the gap and topic on the session |
| `GET /coach/feedback/{session_id}?lang=en\|hi` | One fix, a sentence to try, structure, bridges, unclear words, badges |
| `GET /coach/progress?topic=` | Fillers per minute, pace and gap for each attempt |

Full interactive docs: http://localhost:8000/docs once the app is running.

## Settings

Everything works with no settings. Copy `.env.example` to `.env` only if you want the optional ones.

## Tests

```bash
docker compose run --rm --no-deps -e DATABASE_URL=sqlite:///./test.db backend sh -c "pip install -q pytest==9.1.1 && python -m pytest -q"
```

## Privacy

The microphone and camera are only on during a practice run. The audio file is deleted as soon as it has been transcribed. The session video is kept so you can replay it next to your feedback; it is stored in the backend's Docker volume on the machine running the app, not sent anywhere else. Eye-contact tracking runs in the browser.

## Built During the Hackathon

The baseline commit (`0fd8617`) is the code from before the hackathon. Every commit after it was written during the Wispr Flow x Skalar hackathon.

## Team

[Team member names placeholder]
