# SonicFlow

**Codebase name**: DialogAI

A voice-first speaking coach designed for students in India practicing seminars, presentations, interviews, and YouTube intros. English first, Hindi supported.

## What It Does

**"Said vs Meant"**: Compares the raw Whisper transcript (what you actually said) with Wispr Flow's cleaned text (what you meant to say). This helps you see filler words, hesitations, and unclear phrasing in real time.

## Stack

- **Backend**: FastAPI + SQLite + faster-whisper (local, CPU-based transcription)
- **Frontend**: Next.js 15 + React 19

## Quick Start

```bash
docker compose up --build
```

Then open http://localhost:3000.

**No API keys needed**. The `OPENAI_API_KEY` is optional and only adds an AI coaching pass; without it the app shows "key not set" and uses basic mode.

## Privacy

The microphone is only active during practice sessions. No audio is kept unless you explicitly save it.

## Built During the Hackathon

The baseline commit (`3b32755`) contains pre-hackathon code. Every commit after it was written during the Wispr Flow x Skalar hackathon.

## Team

[Team member names placeholder]
