# DialogAI: Project Context for Round 2

Everything a teammate (or their AI coding assistant) needs to build any part of DialogAI for the Wispr Flow hackathon, Round 2.

**How to use this doc:** give it to Claude or Codex at the start of a session ("Read this project context first"), or save it in the repo root. It covers the hackathon rules, the product, what already exists in the code, what to build, the rules and numbers, and how the pieces fit together. When the code and this doc disagree, trust the code and update the doc.

---

## 1. Hackathon context

### Round 2 brief
- **Task:** build a working voice-first prototype for India. One core flow that works end to end, not a full product.
- **Voice-first:** the main task in the product is done by speaking. Pick something people in India do today by typing, tapping or filling forms, and make it work by voice.
- **Theme chosen:** Inclusive education. We are extending our Round 1 idea (the brief allows this).
- **Time:** 2 days, team of 2.

### Deadline
**One submission only, by 30 Nov, 11:59 pm.** Aim to submit on 29 Nov evening and keep 30 Nov as a buffer.

### What we submit
| Deliverable | Rule |
| --- | --- |
| Code on GitHub | Public; **a `docker-compose.yml` that starts the whole app with one command**; must start and show its main screen **without any secret keys** (features that need a key show a "key not set" message); **about 300+ lines of our own code written during the hackathon** (a starter template with small changes fails) |
| YouTube demo | Public or unlisted, **3 minutes or less**, showing the product working |
| Pitch deck | A PDF covering the problem, our users, what it depends on, and our launch plan |
| Live link | Optional; a small bonus if it works |

### Hard constraints
- **No secret keys required to run.** Every feature must work without API keys (local models, rules, or a demo mode). Keys may only make things better, never be required.
- **Voice-first.** Speaking is the main way to use the product.
- **Wispr Flow must be used** in the product (see section 9).
- **English first, Hindi supported** (including Hinglish code-mixing).
- **Privacy:** microphone only while the user is practising (push-to-talk or an active session), never always-on; no audio kept unless the user saves it.

---

## 2. The product

### One-liner
DialogAI is a speaking friend for presentations: it talks to you in your own language and helps students, and anyone trying to speak up, deliver a seminar, interview answer or YouTube video clearly and confidently.

### Problem (from our Round 1 idea)
Indian students know their topic but lose it when they present. In a seminar or project review they freeze, rush, fill every pause with "basically... actually... so...", and stall mid-sentence while translating from Hindi, Tamil or Telugu into English. Marks, confidence and first impressions depend on how they speak. Practising alone doesn't help: you can't hear yourself.

### Users
- **Primary:** college students, especially first-generation English speakers from tier-2 and tier-3 cities, who think in their mother tongue and present in English (graded seminars, project reviews, paper presentations, vivas, several times a semester).
- **Also:** job seekers preparing for interviews; young creators recording YouTube intros.
- **Scale (from our impact doc):** about 4.5 crore students in higher education (AISHE 2023-24); about 1.1 crore graduates a year; YouTube said in 2025 that over 10 crore Indian channels uploaded within a year.

### The six pillars (promised in Round 1)
1. **A friend in your language:** explanations and encouragement in the language you think in.
2. **Filler words:** every "um", "basically", "you know" marked live; the count drops across attempts.
3. **Clear speech in your own accent:** when you slip into your mother tongue, the sentence comes back in the language you're practising, to say again. Accents are never marked wrong.
4. **Pace and structure:** are you rushing, and did your talk have a clear shape?
5. **Body language and eye contact:** live checks on where you look and how you sit.
6. **Daily practice:** a short daily speaking task, streaks, badges and levels, with progress graphs in the app.

### The core flow (Round 1 idea, steps 1-6)
1. You say: "Friday ko mera seminar hai, solar energy pe, five minutes." It replies and sets up the practice.
2. You present out loud. It transcribes live, marks every filler, tracks pace and checks eye contact.
3. When you slip into Hindi ("matlab, ye cells sunlight ko..."), it hands the sentence back in clear English to say again.
4. It checks structure: did you state your points and close with a summary?
5. It gives one fix, spoken like a senior would ("Great start! Cut down on 'basically' and say your three points at the start.").
6. You present again. Fillers drop, you earn a badge, and the progress graph updates.

### Wispr Flow's role (from all three Round 1 docs)
The raw transcript (Whisper, every filler and pause kept) shows **what you said**. Wispr Flow's clean dictation shows **what you meant**. The gap between them is the coaching, and watching it close is the progress.

### Impact targets (from our impact doc; these are goals, not results)
- Fillers per minute drop at least 30% from the first to the third run of the same talk.
- The said-vs-meant gap shrinks by a third over three runs.
- 70% of interview answers cover situation, action and result.
- Creators halve their retakes.
- 40% of users still practising in week four.
- A 30-student pilot beats a comparison class on seminar marks and delivery scores.

### Main risk (from our impact doc)
Speech recognition on Indian accents and mixed-language speech. Mitigations we committed to: unclear phrases are greyed out, never scored; Whisper double-checks recorded audio; a "That's not what I said" tap flags errors (target under 5% flagged); start with English and Hindi, add other languages as accuracy proves out. Many regional and rural languages are not covered.

---

## 3. Round 2 scope

### Must-have (this is the demo)
| # | Feature | Done when |
| --- | --- | --- |
| M1 | Voice setup in one sentence, with spoken read-back and correction | Saying the setup sentence creates a session with topic, minutes, date and goal; the coach reads it back; "no, seven minutes" corrects it |
| M2 | Present out loud with live transcript, filler highlights, pace meter, timer | Already exists; works in the demo flow |
| M3 | Said vs meant: Whisper raw beside Wispr Flow clean, gap scored | Feedback screen shows both texts side by side, differences highlighted, gap percentage per attempt |
| M4 | Structure checklist per goal | Seminar: points stated up front, summary at the end. Interview: situation, action, result |
| M5 | Bridge cards for Hindi or Hinglish slips, with "Say it again" | Each mixed sentence appears with an English version; saying it again marks "Perfect!" at 80% word match |
| M6 | One fix, spoken in English or Hindi | One sentence of advice plus one sentence to try, played with browser speech |
| M7 | Present again, progress chart, four starter badges | Three runs on the same talk show a chart; Filler Fighter, Steady Pace, Eye Contact Ace, Comeback |
| M8 | Unclear words greyed and never scored; "That's not what I said" flag | Low-confidence phrases render grey; flagged phrases are excluded from scoring |
| M9 | Starts with no secret keys | Fresh clone, no .env, both apps run and the full flow works |

### Should-have (only after must-haves work)
- Goal chips (Seminar, Interview prep, YouTube intro) with a structure card per goal.
- Audience Q&A: two spoken questions after a run; answers get a filler count and one tip.
- Eye-contact dot (MediaPipe face analysis already exists).
- Daily one-minute task card and streak.
- Error cases: noise check, silence prompt, mic denied, LLM fallback.
- "Simulate voice note" button standing in for WhatsApp.

### Later (roadmap slide only)
Real WhatsApp and phone practice; group discussion with AI voices; coaching in Tamil, Telugu, Bengali, Marathi; XP, levels and weekly challenges; cloud accounts and sync; the 30-student pilot.

---

## 4. Screens and behaviour

| Screen | What the user does | What the app says or shows |
| --- | --- | --- |
| Welcome / goal | Picks a goal chip, or just speaks | Coach: "Hi! What are we practising today?" |
| Voice setup | Says or dictates (Wispr Flow) "I have a seminar on solar energy on Friday, five minutes" | Coach: "Solar energy, five minutes, Friday. Is that right?" Structure card: opening, three points, summary |
| Practice | Presents out loud | Timer, live transcript, fillers in coral, pace meter, eye-contact dot |
| Feedback | Reads and listens | Said vs meant, stats, structure checklist, bridge cards, one spoken fix, buttons "Present again" and "Face the audience" |
| Progress | Views | Fillers per minute and pace per attempt (line chart), badges, streak, daily task |
| Q&A (should) | Answers two spoken questions | Filler count and one tip per answer |

**Tone:** short, calm sentences; numbers read slowly; every edit confirmed out loud ("Changed to seven minutes").

---

## 5. Existing codebase

The project lives in one folder with two apps. **Neither folder is a git repository yet**; creating the public GitHub repo is the first task.

```
comm_hub/
  dialogai-backend/    FastAPI + Python 3.10 (.venv inside; no requirements.txt yet)
  dialogai-frontend/   Next.js 15, React 19, TypeScript, Tailwind 4
```

### 5.1 Backend (`dialogai-backend`)

**Run:** `uvicorn app.main:app --reload` (port 8000). API docs at `/docs` when DEBUG is true. Health check: `GET /health`.

**Key installed packages** (use these to write `requirements.txt`): fastapi 0.115.0, uvicorn 0.30.6, SQLAlchemy 2.0.35, pydantic 2.9.2, pydantic-settings 2.5.2, faster-whisper 1.1.1 (with ctranslate2 4.8.0, av 17.1.0), numpy 2.2.6, openai 1.59.2 (optional), python-jose 3.3.0, passlib 1.7.4, bcrypt 4.0.1, python-multipart 0.0.9, email-validator 2.2.0, reportlab 4.2.5, httpx 0.28.1, pytest.

**Configuration** (`app/config.py`, all have safe defaults, so no .env is required):
| Setting | Default | Notes |
| --- | --- | --- |
| DATABASE_URL | `sqlite:///./local.db` | Tables are created at startup with `create_all` |
| JWT_SECRET_KEY | `CHANGE_ME_IN_PRODUCTION` | Fine for local demo |
| CORS_ORIGINS | localhost:3000, localhost:3001 | |
| OPENAI_API_KEY | none | Optional; without it the NLP step uses heuristics |
| OPENAI_MODEL | gpt-4o-mini | Only used when a key is set |
| WHISPER_MODEL | base | "tiny" faster, "small" better for accents |
| ENABLE_PROSODY | true | Pitch and volume analysis |

**API routes** (router prefixes in `app/api/routes/__init__.py`):
| Method and path | Purpose |
| --- | --- |
| POST /auth/register, /auth/login, /auth/refresh, /auth/logout; GET /auth/me | JWT auth |
| POST /sessions/create; POST /sessions/{id}/start; POST /sessions/{id}/end; GET /sessions/{id}; GET /sessions | Session lifecycle |
| POST /feedback/upload/{session_id} | Upload audio (and optional video) after a run; analysis runs in a background task, returns 202 |
| GET /feedback/video/{session_id} | Recorded video |
| WS /feedback/live/{session_id} | Live feedback stream (token check is a TODO) |
| GET /analytics/session/{id}; GET /analytics/session/{id}/details; GET /analytics/history | Scores, insights, history |
| POST /cv/engagement; POST /cv/events; GET /cv/... summary | Body-language samples and live coach events from the browser |
| GET /reports/{session_id}/pdf; GET /reports/{session_id}/csv | Reports |
| /admin/... | Admin users, sessions, health |

**Analysis pipeline** (`app/intelligence/pipeline.py`, runs after upload; status on `sessions.analysis_status`: pending, processing, done or failed):
1. Speech analysis: fillers, hedges, pace timeline, pauses (`speech/analyser.py`, `speech/fillers.py`).
2. Prosody: pitch variety, volume, trailing off (`speech/prosody.py`).
3. Body language from the browser's samples (`vision/body_language.py`).
4. NLP enrichment: scenario rubric, rewrites, drills; GPT only when a key is set (`nlp/gpt_analyser.py`, `nlp/coach.py`, `nlp/clarity.py`).
5. Scores, weighted per scenario (`scoring/__init__.py`).
6. Saves Transcript rows, FeedbackLog, CommunicationScore, Report and a SessionInsight JSON that the analytics page renders.

**Transcription** (`speech/transcriber.py`): faster-whisper, local CPU (int8), model downloaded once and cached; produces segments with word timings and word probabilities (`types.py`: `WordTiming.probability`).

**Filler detection** (`speech/fillers.py`): context-aware, walks tokens and uses punctuation and neighbours. Kinds: vocal (um, uh), verbal (like, you know, I mean, basically, only in filler position), vague (and stuff), hedge (I guess, maybe; not counted as fillers), repetition ("I I").

**Scenarios** (`intelligence/scenarios.py`): six profiles, each with a pace range, score weights, a content rubric and a filler tolerance per minute.
| Scenario key | Pace range (wpm) | Filler tolerance |
| --- | --- | --- |
| interview_simulation | 120-160 | 2.5 / min |
| presentation_practice | 120-160 | 3.0 / min (default) |
| public_speaking | 110-150 | 3.0 / min |
| meeting_simulation | 130-170 | 2.5 / min |
| group_discussion | 120-165 | 3.0 / min |
| casual_conversation | 120-180 | 4.0 / min |

**Database models** (`app/models`): User; Scenario; CommunicationSession (status, started_at, ended_at, duration, video_path, analysis_status); Transcript (speaker, sequence, text, offsets, confidence); FeedbackLog (category, severity, message, timestamp, source); CommunicationScore (clarity, confidence, engagement, overall, filler count, wpm, body, content, pace); EngagementMetric (eye contact, attention, expression, head pose, body metrics); Report; SessionInsight (JSON).

**Tests:** `tests/` has pytest suites for the coaching pipeline, clarity, reporting, scenarios and the speech analyser. Run `pytest` from the backend folder.

### 5.2 Frontend (`dialogai-frontend`)

**Run:** `npm install`, then `npm run dev` (port 3000). Needs `NEXT_PUBLIC_API_URL` (defaults to `http://localhost:8000`; example in `.env.local.example`).

**Main dependencies:** next 15.5, react 19.1, tailwindcss 4, framer-motion, recharts, lucide-react, @mediapipe/tasks-vision, shadcn-style primitives written by hand in `src/components/ui`.

**Pages** (`src/app`): `/` landing; `/login`, `/register`; `/dashboard` (scenario grid, sessions list); `/session` (practice); `/analytics` and `/analytics/[sessionId]` (results); `/admin`.

**Practice session** (`src/app/session/page.tsx`): phases setup, preflight, countdown, recording, finishing. During recording:
- `use-media-capture.ts` records audio and video with MediaRecorder.
- `use-live-speech.ts` gives the live transcript with the browser Web Speech API (SpeechRecognition).
- `lib/filler-detector.ts` detects fillers on the client (same kinds as the backend).
- `use-live-coach.ts` + `lib/live-coach.ts` run rule-based live alerts and post them to `/cv/events`.
- `use-face-analysis.ts` / `use-body-analysis.ts` use MediaPipe (eye contact, gaze, distance, posture) and post samples to `/cv/engagement`.
- At the end, audio (and video) goes to `/feedback/upload/{id}`; the analytics page polls and renders the insight.

**Components:** `components/session` (live waveform, webcam panel, live transcript, live coach panel, prompt card, timer, preflight checklist, overlays); `components/analytics` (AI coach, rubric card, score gauge, speech breakdown, speech stats chart, transcript viewer, trend chart, feedback timeline, report card, video player).

**API client:** `src/lib/api.ts` (`api`, `analyticsApi`, `liveApi`, `adminApi`). Tokens are kept in localStorage (fine for the demo).

**Design system:** dark "studio" theme: ink background, amber `signal` for primary and live states, teal `pulse` for positive, coral `flag` for fillers and alerts; Instrument Serif headings, Inter body, IBM Plex Mono for numbers; animated waveform component.

---

## 6. What to build, by role

Roles from our 2-day plan. Either teammate can take either role; the work below is written so an AI assistant can pick it up.

### 6.1 Backend and speech pipeline
1. **requirements.txt** from the package list in 5.1; confirm `uvicorn app.main:app` starts on a fresh machine with no .env.
2. **Voice setup parsing:** new route, for example `POST /setup/parse`. Input: the setup sentence. Output: goal, topic, minutes, date, missing fields, and a read-back line. Rules first (numbers and "minute(s)", weekday names and "kal"/"tomorrow", goal words like seminar, interview, YouTube); LLM only if a key is set.
3. **Indian fillers:** add "basically" (already handled), "matlab", trailing "na", "what to say", "means" to the backend filler detector and the client detector, respecting filler-position rules.
4. **Low-confidence flags:** mark words with probability under 0.6 (Whisper) as unclear; exclude them from filler counts and scores; include them in the insight so the UI can grey them.
5. **Bridge detection:** find sentences with Devanagari characters or Hinglish words (word list); produce an English version (LLM if a key is set; otherwise an offline translator if one works, or a demo phrase list). Return a list of `{original, english}`.
6. **Said-vs-meant gap:** accept the clean Wispr Flow text for an attempt; compute a word-level diff against the raw Whisper transcript (Python `difflib`); return the gap percentage and the changed spans.
7. **One-fix coach:** pick the single biggest issue from the scores (fillers over tolerance, pace out of range, missing structure item, bridge needed); fill an English or Hindi template; return `{fix_text, try_sentence, language}`. The existing `nlp/coach.py` is the place to extend.
8. **Badges:** compute per attempt (rules in section 8) and store them in the session insight.
9. **Progress data:** fillers per minute, pace and gap per attempt for the same talk.

### 6.2 Frontend
1. **Setup screen:** goal chips, mic button, a text box that Wispr Flow can dictate into, read-back with Yes / Edit, structure card.
2. **Practice screen:** reuse the existing session page; make sure transcript, filler highlights, pace meter, timer and eye-contact dot are visible.
3. **Feedback screen:** said vs meant panel (two columns, highlighted differences, gap %), stats, structure checklist, bridge cards with "Say it again", the one fix spoken with `speechSynthesis` (pick an `en-IN` or `hi-IN` voice; fall back to English), greyed unclear words, a "That's not what I said" button.
4. **Progress screen:** reuse `trend-chart.tsx`; badges; daily task card.
5. **Error states:** mic denied, silence over 5 seconds ("No rush, go on to your next point."), noisy room warning, analysis failed.
6. **Do not run `next build` while `next dev` is running** in the same folder; it breaks the dev server's CSS. Use `npx tsc --noEmit` and `npm run lint` to check.

### 6.3 Wispr Flow integration
See section 9.

### 6.4 Repo, Docker, README and deployment
- **Docker (required):** a `Dockerfile` for the backend (Python 3.10, ffmpeg, requirements, Whisper model pre-downloaded at build time so first start needs no download), a `Dockerfile` for the frontend (multi-stage `next build` then `next start`; `NEXT_PUBLIC_API_URL` as a build argument), and a root `docker-compose.yml` with both services, a volume for the SQLite file, and no required environment variables. Test `docker compose up` on a clean machine.
- **"Key not set":** any feature that would use an optional key shows a clear "key not set, using basic mode" message instead of failing.
- **Our own code:** make the first commit "Baseline: DialogAI code from before the hackathon", then commit all hackathon work in small, dated commits, and list in the README which features are new. This keeps the 300-line rule transparent.
- One public GitHub repo containing both apps; `.gitignore` for `.venv`, `node_modules`, `.next`, `local.db`, `videos/`, `.env*` (keep `.env.local.example`).
- README: what it is, a 30-second GIF or screenshots, setup in under 10 minutes for both apps, "runs with no keys", optional keys and what they improve, Wispr Flow note.
- Fresh-clone test on another laptop before submitting.
- Optional live link: frontend on a free host; the Whisper backend needs a machine with enough memory, so only add a live link if it is reliable.

### 6.5 Pitch deck and video
- Deck: problem, users (with the numbers in section 2), what it depends on (Whisper, Wispr Flow, browser speech, MediaPipe, optional LLM), how it works, demo screenshots, launch plan (college pilot, then WhatsApp practice, then more languages), roadmap, team.
- Video script in section 13.

---

## 7. Proposed API contract for new features

These are suggestions; agree on them together before building.

```
POST /setup/parse
  request:  { "text": "I have a seminar on solar energy on Friday, five minutes" }
  response: { "goal": "presentation_practice", "topic": "solar energy",
              "minutes": 5, "date": "2026-12-04", "missing": [],
              "readback": "Solar energy, five minutes, Friday. Is that right?" }

POST /coach/said-vs-meant/{session_id}
  request:  { "clean_text": "<text Wispr Flow typed>" }
  response: { "gap_percent": 18.4,
              "changes": [{ "raw": "basically the cells", "clean": "the cells" }] }

GET /coach/feedback/{session_id}
  response: { "fix_text": "Great start! Cut down on 'basically' and say your three points at the start.",
              "try_sentence": "Today I'll cover three points: cost, efficiency and storage.",
              "language": "en",
              "structure": { "points_up_front": false, "summary": true },
              "bridges": [{ "original": "matlab ye cells sunlight ko absorb karte hain",
                            "english": "These cells absorb sunlight." }],
              "unclear_spans": [{ "text": "...", "start": 12.4, "end": 13.1 }],
              "badges": ["filler_fighter"] }

GET /coach/progress?topic=solar%20energy
  response: { "attempts": [{ "n": 1, "fillers_per_min": 9.0, "wpm": 172, "gap_percent": 31 },
                           { "n": 2, "fillers_per_min": 5.2, "wpm": 150, "gap_percent": 22 }] }
```

---

## 8. Rules and numbers

| Rule | Value |
| --- | --- |
| Filler words | English: um, uh, like (not as a verb), you know, basically, actually, so (filler position); Hindi/Hinglish: matlab, trailing "na", what to say |
| Pace target (presentation) | 120-160 words per minute |
| Filler tolerance (presentation) | 3 per minute |
| Unclear word | Whisper word probability under 0.6 (browser speech gives one confidence per phrase, not per word, and sometimes 0; treat 0 as unknown) |
| Silence prompt | after 5 seconds |
| Noise warning | room level above about -40 dBFS during a 3-second mic check |
| Bridge "Perfect!" | at least 80% of the English words match on the retry |
| Badge: Filler Fighter | under 3 fillers per minute in a run |
| Badge: Steady Pace | average pace within 120-160 wpm |
| Badge: Eye Contact Ace | eye contact 70% or more of the run |
| Badge: Comeback | attempt 3 has fewer fillers per minute than attempt 1 |
| Accent policy | never scored; Indian English is correct English |

---

## 9. Wispr Flow integration

Wispr Flow is a desktop dictation app: hold its shortcut, speak, and it types clean text (fillers removed, punctuation added) into whatever text box has focus. It needs no API key, which suits the no-keys rule.

**Where we use it**
1. **Setup:** the student dictates the setup sentence into the setup box.
2. **Said vs meant (the key feature):** during a run, the app records raw audio for Whisper, while Wispr Flow types the clean version into a "What you meant" box. After the run, the backend diffs the two.
3. **Corrections and notes:** "That's not what I said" corrections and notes are dictated with Wispr Flow.

**First thing to test (Day 1 morning):** whether Wispr Flow and the browser can use the microphone at the same time on our laptops.
- **If yes:** use the flow above.
- **If no (fallback):** record the run with the browser (Whisper gets the raw audio); on the feedback screen, the student dictates their key sentences again with Wispr Flow, and we diff those against the matching raw sentences.
- **Also:** ask the organisers whether a Wispr Flow API is available; if so it can replace the desktop step.

---

## 10. Running with no secret keys

| Part | Works with no keys by | Better with a key |
| --- | --- | --- |
| Transcription | Local faster-whisper (already in backend) | Not needed |
| Setup parsing | Rules | LLM for messy sentences |
| Fillers, pace, structure | Existing rule-based analysis | Existing optional GPT pass |
| Clean transcript | Wispr Flow dictation | LLM cleanup if Wispr Flow is unavailable |
| Bridge English | Offline translator if good enough, else a demo phrase list | LLM translation |
| One fix | Templates chosen from scores | LLM wording |
| Spoken replies | Browser speechSynthesis | Not needed |
| Data | SQLite (default) and browser storage | Not needed |

---

## 11. Languages and privacy

- **Languages:** English is the main practice and coaching language; Hindi and Hinglish are understood, and coaching can be spoken in Hindi. Other Indian languages are roadmap only.
- **Privacy:** the mic records only during a practice run; audio is used for analysis and kept only if the user keeps the recording; no third-party analytics; no data sold or shared.

---

## 12. Working agreements (also for AI assistants)

- Keep the app runnable after every merge; merge to main at each checkpoint.
- Never add a dependency that needs a paid key; keys must stay optional.
- Reuse existing modules (filler detector, scenarios, coach, trend chart, session page) instead of rewriting them.
- Backend checks: `pytest`. Frontend checks: `npx tsc --noEmit` and `npm run lint`; do not run `next build` while the dev server runs.
- Keep facts that users see (pace targets, badge rules) in one place in code so the UI and backend agree.

---

## 13. Demo video script (3 minutes or less)

| Time | What the video shows |
| --- | --- |
| 0:00-0:20 | Hook: a student freezes and says "basically" in a seminar. "Practising alone doesn't work: you can't hear yourself." |
| 0:20-0:45 | Voice setup: "Friday ko mera seminar hai, solar energy pe, five minutes." The coach reads it back. |
| 0:45-1:20 | First run with fillers and a Hindi slip; live transcript, filler highlights, pace meter. |
| 1:20-2:00 | Feedback: said vs meant from Wispr Flow, a bridge card, the spoken fix in Hindi, structure checklist. |
| 2:00-2:30 | Second run is smoother; the chart shows fillers dropping; badge earned. |
| 2:30-2:55 | Why voice-first, how Wispr Flow fits, roadmap (WhatsApp, more languages). |

---

## 14. Risks and fallbacks

| Risk | Fallback |
| --- | --- |
| Wispr Flow and the browser can't share the mic | Dictate key sentences again on the feedback screen (section 9) |
| Whisper slow on a laptop CPU | Use the base model; record the video on the fastest laptop |
| No Hindi voice for spoken replies | Show the fix as text, speak it in English |
| Offline Hindi-to-English translation is weak | Demo phrase list; say an LLM key improves it |
| Running out of time | Must-haves only until the Day 2 15:30 feature freeze |

---

## 15. Submission checklist

- [ ] Public repo; `docker compose up` starts both apps on another laptop with no .env file and shows the main screen
- [ ] Features needing a key show "key not set" instead of failing
- [ ] Baseline commit plus dated hackathon commits; README lists what's new (300+ lines of our own code)
- [ ] Submitted once, before 30 Nov 11:59 pm
- [ ] README with setup, screenshots and the Wispr Flow note
- [ ] Demo video uploaded (public or unlisted), 3 minutes or less
- [ ] Pitch deck PDF: problem, users, dependencies, launch plan, roadmap
- [ ] Live link only if it works reliably

---

## 16. Open questions

- Does the hackathon provide a Wispr Flow API, or only the desktop app?
- Can Wispr Flow and the browser share the mic on both laptops?
- Is an offline Hindi-to-English translator good enough, or do we use a phrase list for the demo?
- Which laptop runs Whisper fast enough for the recording?
- Who records the voiceover for the video?

## Glossary

- **Said vs meant:** raw transcript (every filler) next to the clean Wispr Flow transcript.
- **Bridge card:** a sentence spoken in Hindi or Hinglish, shown with its English version to say again.
- **One fix:** the single most useful piece of advice after a run.
- **Filler tolerance:** fillers per minute allowed before it counts as a problem, per scenario.
- **Keyless mode:** the app running with no API keys at all.
