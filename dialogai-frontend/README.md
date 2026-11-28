# DialogAI — Frontend Foundation

Phase 2 of DialogAI: the Next.js frontend's auth flow and dashboard shell,
wired to the live backend from phase 1. Tested end-to-end against a running
instance of that backend — see "What's been verified" below.

## What's included

- **Landing page** — hero, a real "pipeline" walkthrough (capture → analyze →
  feedback → score), and a scenario preview grid.
- **Auth pages** — `/login` and `/register`, calling the backend's real
  `/auth/*` endpoints, with inline validation and error states (not just
  happy-path UI).
- **Auth context** — `AuthProvider` holds the current user, exposes
  `login` / `register` / `logout`, and restores session on page load by
  calling `/auth/me` with the stored token.
- **Protected dashboard** — `/dashboard` redirects to `/login` if you're not
  authenticated. From there: a scenario grid that creates *and* starts a
  real session against the backend, and a sessions list reading from
  `/sessions` with a working "End session" action.
- **Design system** — dark "studio/audio-meter" theme (ink background, amber
  signal accent, teal/coral for secondary states), Instrument Serif + Inter +
  IBM Plex Mono type pairing, and a signature animated waveform component
  used across the landing hero and auth pages. See design notes below.
- **shadcn/ui-style primitives**, hand-authored (Button, Card, Input, Label,
  Badge) — `ui.shadcn.com` wasn't reachable from the sandbox this was built
  in, so these were written directly rather than pulled via the CLI. They
  follow the same conventions, so the real `shadcn` CLI will work normally
  against this project going forward.

## What's deliberately not here yet

The live capture screen (mic/webcam/screen-share), the WebSocket real-time
feedback stream, the analytics dashboard with charts, session replay, PDF/CSV
report viewing, and the admin UI. Starting a scenario right now creates and
immediately starts a real session record in the backend — same lifecycle
the eventual capture screen will drive — but there's no recording UI wired
to it yet. That's the natural next phase once the backend's speech/NLP/CV
modules exist to actually feed it data.

## A security tradeoff worth knowing about

Tokens are stored in `localStorage` (see `src/lib/api.ts`), not httpOnly
cookies. That's simpler to wire up for this phase but means they're
readable by any JS on the page — an XSS risk. Before a real production
launch, route auth through Next.js server route handlers that set httpOnly
cookies instead. Flagged here so it doesn't get forgotten, same as the
backend's process-local token-revocation note.

## Quickstart

```bash
cp .env.local.example .env.local
# edit .env.local if your backend isn't on localhost:8000

npm install
npm run dev
```

Requires the DialogAI backend (phase 1) running and reachable at the URL in
`NEXT_PUBLIC_API_URL`. Build for production with `npm run build && npm start`.

## Design notes

The subject is real-time audio/communication analysis, so the visual
language leans into a "studio meter" feel rather than a generic SaaS look:

- **Color** — `ink` (#11151B) background with `ink-raised`/`ink-line` for
  surfaces and hairlines, `signal` amber (#FF9F4A) as the primary action
  color (evokes a recording/level indicator), `pulse` teal (#54D6C4) for
  secondary/positive states, `flag` coral (#FF6B6B) for alerts and filler-
  word warnings, `slate` for muted text.
- **Type** — Instrument Serif for display headlines (used sparingly, with
  italic for emphasis), Inter for body text, IBM Plex Mono for anything
  data-like: scores, timestamps, session IDs — reinforcing the "meter
  readout" feel.
- **Signature element** — `src/components/waveform.tsx`, a row of bars
  animating at slightly offset phases so it reads as "actively listening"
  rather than a generic spinner. Used in the hero, both auth pages, and
  reusable wherever a "live" moment needs marking. Respects
  `prefers-reduced-motion`.

## What's been verified (not just written)

- `npm run build` passes clean: TypeScript compiles with no errors, ESLint
  passes, all 4 routes (`/`, `/login`, `/register`, `/dashboard`) prerender
  successfully.
- Ran the dev server against a live instance of the phase-1 backend
  (real Postgres, real FastAPI) and confirmed: all pages return 200, the
  landing page's rendered HTML contains the actual copy (not a blank
  shell), and a real CORS preflight from `http://localhost:3000` to the
  backend returns the correct `Access-Control-Allow-*` headers.
- Replayed the exact request sequence the UI triggers — register, login,
  create session, start session, list sessions — directly against the live
  backend with the frontend's origin header, confirming the field names and
  shapes in `lib/types.ts` / `lib/api.ts` match the backend's Pydantic
  schemas exactly.
- Note: `next/font/google` (Instrument Serif, Inter, IBM Plex Mono) needs
  network access to `fonts.googleapis.com` / `fonts.gstatic.com` at build
  time — standard for any Next.js app using next/font, but worth knowing if
  your build environment has restricted network egress.

## Project layout

```
src/
  app/
    page.tsx              Landing page
    login/page.tsx         Login
    register/page.tsx      Register
    dashboard/
      layout.tsx            Auth guard + nav wrapper
      page.tsx               Scenario grid + sessions list
  components/
    auth/
      auth-provider.tsx      Auth context (user, login/register/logout)
      protected-route.tsx     Redirects unauthenticated users
    dashboard/
      nav.tsx, scenario-grid.tsx, sessions-list.tsx
    ui/                      Button, Card, Input, Label, Badge
    waveform.tsx             Signature animated visual
  lib/
    api.ts                  Typed fetch client, token storage, auto-refresh
    types.ts                 Types mirroring the backend schemas
    utils.ts                  cn() class-merge helper
```

## Suggested next phase

Two reasonable directions: (a) the live capture screen — webcam/mic
permissions UI and a placeholder feedback stream, which becomes real once
the backend's speech/CV modules exist, or (b) those backend modules
themselves (Whisper transcription + filler-word/clarity scoring), so there's
real data to capture. Let me know which.
