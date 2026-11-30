# SonicFlow

**Codebase name**: DialogAI

A voice-first speaking coach for students in India practising seminars, presentations, interviews and YouTube intros. English first, Hindi supported.

## Quick Start

```bash
docker compose up --build
```

Then open http://localhost:3000.

**No API keys needed.** The first build downloads every package and the Shruti speech model (about 32 MB), so allow 15-40 minutes depending on your connection. Later starts take seconds. `OPENAI_API_KEY` is optional and only adds AI wording on top (see [Runs without keys](#runs-without-keys)).

## What It Does

1. **Set up by voice.** Say "Seminar on solar energy on Friday, five minutes" (or "Friday ko mera seminar hai, solar energy pe") and the app fills in the goal, topic, length and date, then reads it back.
2. **Practise.** The browser records your run. Live, it counts fillers and watches eye contact through the webcam.
3. **Said vs meant.** Wispr Flow writes down what you said, with Shruti as the built-in backup. Nothing is translated: if you switch to Hindi, the transcript stays in Hindi. SonicFlow corrects that transcript to show what you meant, then marks, counts and lists every filler, removed word and change. You can edit the corrected version by typing or with Wispr Flow. The gap between the two is your score to beat.
4. **One fix.** Instead of a wall of tips, you get the single biggest thing to change, and something to say again. Choose English or Hindi before practice or on the results page; Quill's live tips and the coaching on the results page follow it.
5. **Track progress.** Fillers per minute, pace, Hindi slips per minute and the said-vs-meant gap for every attempt, plus badges.

### What the coach checks

| Check | How |
| --- | --- |
| Fillers | "um", "like", "basically", plus Indian English and Hinglish ones: "matlab", "what to say", "kya bolun", a trailing "na" |
| Hindi slips (bridges) | Any Hindi script, a clearly Hindi word in English letters ("bahut"), or two words that could also be names. Each slip is highlighted and timed, with hints for common Hindi words in English letters and a full English version when a key is set. Clarity drops by 2 points per slip plus 0.4 for every 1% of Hindi words (30 at most). Slips also affect the one fix, reports and progress |
| Pace | Words per minute against the scenario's range (120-160 for presentations) |
| Structure | Did you say your points up front, and did you sum up at the end? |
| Eye contact | MediaPipe face tracking in the browser |

**Badges:** Filler Fighter (under 3 fillers a minute), Steady Pace (120-160 words a minute), Eye Contact Ace (70% or more), Comeback (30% fewer fillers than your last attempt).

## How Wispr Flow Is Used

Wispr Flow is desktop dictation that types into whatever box is focused. SonicFlow uses it in three places:

- **Your transcript:** choose Wispr Flow before recording, click in its box and start Wispr Flow in hands-free mode. When you finish, stop Wispr Flow, wait for your words to appear and select **Analyse**. That text is what gets analysed. The recording provides the pace and pauses; word times are estimates.
- **Setup:** dictate the setup sentence with Wispr Flow into the setup box.
- **Said vs meant:** after a run, the "What you meant" box already holds a corrected version of your talk. Use Wispr Flow to change or re-say any part of it, then compare it with what you said.

Set these once in Wispr Flow:

1. **Settings → General → Languages:** turn Auto-detect off and choose **Hinglish**. Hindi is then written in English letters.
2. **Style → Auto cleanup:** choose **None**. Any other level removes fillers before SonicFlow can count them.

Each person needs the Wispr Flow desktop app on their own computer, signed in to any Wispr account, and an internet connection. Their Wispr and SonicFlow accounts don't have to match, because Wispr Flow simply types into the box. No API key is needed. On a live site, each person still uses the app on their own computer. (Wispr isn't currently offering its API, so SonicFlow uses the desktop app.)

### Built-in backup: Shruti

If the Wispr Flow text is missing or clearly doesn't fit the length of the recording, or you choose Shruti, [Shruti](https://huggingface.co/udgamlabs/Shruti-ONNX) transcribes the recording on the computer running SonicFlow. No key, extra app or account is needed. If you run SonicFlow yourself, this works offline; on a live site, the recording is uploaded to that site's server. It's a small Apache-2.0 model for Hindi, English and Hinglish that writes Hindi in Devanagari and English in Latin letters. It runs in a separate process, so the app stays responsive while the model loads.

Good to know:

- Text that is only partly cut off can still pass the length check, so look at your words before selecting **Analyse**.
- Shruti adds no punctuation, so SonicFlow adds it from your pauses. Some fillers that depend on commas, such as "like", can be missed.
- Neither option says how sure it is of each word, so new recordings have no greyed-out "unclear" words.
- Only Hindi is checked for slips. Shruti can mistake Indian-accented English for Hindi, so check the transcript if a slip looks wrong.
- The PDF report can't display Devanagari, so it shows `[Hindi]` instead.

## Runs Without Keys

| Part | With no keys | With `OPENAI_API_KEY` |
| --- | --- | --- |
| Transcription | Wispr Flow desktop app, or built-in Shruti (CPU) | Same |
| Setup parsing | Rules (English and Hindi words for numbers and days) | Same |
| Fillers, pace, structure, badges | Rules | Same |
| One fix | Templates picked from your numbers | Same, plus an AI coaching pass on the full report |
| "What you meant" text | Fillers, repeats, a/an, capitals and basic punctuation corrected by rules | Adds wider grammar, misheard words and Hindi parts in English. The original transcript doesn't change |
| Bridges (Hindi slips) | Detected, with English hints for common Hindi words in English letters | Adds a full English sentence beside the original |
| Data | SQLite in a Docker volume | Same |

Without a key the API reports `"OPENAI_API_KEY not set: using basic mode"` so the UI can say so.

## Architecture

```
Browser (Next.js)                         Backend (FastAPI)
 - mic + webcam recording                  - Wispr Flow text, or built-in Shruti
 - live filler count, eye contact  ──────▶ - fillers, Hindi slips (bridges), pace
 - Wispr Flow types into text boxes        - said vs meant (difflib)
                                           - one fix, badges, progress
                                           - SQLite (or Postgres via DATABASE_URL)
```

Key backend code:

- `dialogai-backend/app/intelligence/nlp/setup_parser.py`: voice setup sentence to fields
- `dialogai-backend/app/intelligence/speech/transcriber.py`: Wispr Flow text first, then Shruti
- `dialogai-backend/app/intelligence/speech/audio.py`: finds speech and pauses, used for timing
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
| `GET /coach/progress?topic=` | Fillers per minute, pace, Hindi slips per minute and gap for each attempt |

Full interactive docs: http://localhost:8000/docs once the app is running.

## Settings

Everything works with no settings. Copy `.env.example` to `.env` only if you want the optional ones.

## Tests

```bash
docker compose run --rm --no-deps -e DATABASE_URL=sqlite:///./test.db backend sh -c "pip install -q pytest==9.1.1 && python -m pytest -q"
```

## Privacy

The microphone and camera are only on during a practice run. The browser's live transcript may use an online speech service. If you use Wispr Flow, its app also processes your voice online under Wispr's own privacy policy. Shruti works entirely on the machine running the app. With `OPENAI_API_KEY` set, transcripts are sent to OpenAI. The uploaded audio file is deleted after analysis. The session video is kept so you can replay it next to your feedback; it is stored in the backend's Docker volume on the machine running the app, not sent anywhere else. Eye-contact tracking runs in the browser.

## Built During the Hackathon

The baseline commit (`0fd8617`) is the code from before the hackathon. Every commit after it was written during the Wispr Flow x Skalar hackathon.

## Team

[Team member names placeholder]
