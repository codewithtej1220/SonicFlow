# SonicFlow frontend

The SonicFlow web app, built with Next.js 15, React 19, TypeScript and Tailwind CSS 4. To run the whole project with one command, follow the [main README](../README.md).

## Pages

| Page | What it does |
| --- | --- |
| `/` | Introduces SonicFlow |
| `/demo` | Sample practice run that needs no account, microphone or camera |
| `/register`, `/login` | Create an account or log in |
| `/dashboard` | Daily challenge, XP, goals, six practice types, recent sessions and the Quill tour |
| `/goals` | Type or speak a goal, get suggested details, save it and start practising |
| `/session` | Record with a microphone or camera, choose Wispr Flow or Shruti, and get live tips from Quill |
| `/analytics/[sessionId]` | Quill's tip, Hindi slips, said vs meant, scores, transcript, video replay, and PDF and CSV downloads |
| `/analytics` | Trends, score history, streak, badges and Quill's stages |
| `/admin` | Accounts, sessions and system status for administrators |

## Run only the frontend

The backend must be running at the address in `NEXT_PUBLIC_API_URL` (`http://localhost:8000` by default). Without changing the backend's `CORS_ORIGINS`, use port 3000 or 3001.

```bash
npm install
npm run dev
```

To use another backend address, copy `.env.local.example` to `.env.local` and change it there. The address is built into the app, so run `npm run build` again if you change it for production.

## Where things are

- `src/app`: pages and global styles
- `src/components`: page sections, practice tools, results and shared UI
- `src/hooks/use-media-capture.ts`: microphone, camera and recording
- `src/hooks/use-live-speech.ts`: the browser's live transcript, pace and filler tracking
- `src/hooks/use-body-analysis.ts`: eye contact, posture and gestures, using MediaPipe
- `src/lib/live-coach.ts` and `live-coach-hi.ts`: Quill's live tips in English and Hindi
- `src/lib/filler-detector.ts`: filler rules that closely follow the backend's
- `src/lib/api.ts`: backend requests, logins and downloads
- `src/lib/practice.ts`: goals and practice details saved in the browser

## Good to know

- Microphone and camera access need `localhost` or HTTPS.
- The live transcript depends on the browser's speech recognition. Chrome and Edge support it and may process speech online. Recordings can still be analysed without it.
- Camera feedback downloads its MediaPipe models when the camera is first used, so it needs an internet connection. Video frames are analysed in the browser. The measurements and the recorded video are sent to the SonicFlow backend for feedback and replay.
- Login tokens are kept in the browser's local storage.
