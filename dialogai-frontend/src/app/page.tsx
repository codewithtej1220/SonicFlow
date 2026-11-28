import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Waveform } from "@/components/waveform";
import type { ScenarioType } from "@/lib/types";

const PIPELINE = [
  { step: "01", label: "Capture", detail: "Mic, webcam, and typed input recorded together for one session." },
  { step: "02", label: "Analyze", detail: "Speech, language, and visual signals scored as you talk." },
  { step: "03", label: "Feedback", detail: "Short, specific notes surface live — not after the fact." },
  { step: "04", label: "Score", detail: "Clarity, confidence, and engagement rolled into a session report." },
];

const SCENARIOS: { type: ScenarioType; name: string; detail: string }[] = [
  { type: "interview_simulation", name: "Interview Simulation", detail: "Mock interviews with follow-up and challenge questions." },
  { type: "presentation_practice", name: "Presentation Practice", detail: "Timed delivery feedback on a structured talk." },
  { type: "public_speaking", name: "Public Speaking", detail: "Pacing and clarity feedback for a larger audience." },
  { type: "meeting_simulation", name: "Meeting Simulation", detail: "Practice concise, structured updates." },
  { type: "group_discussion", name: "Group Discussion", detail: "Turn-taking and relevance in a multi-voice setting." },
  { type: "casual_conversation", name: "Casual Conversation", detail: "Low-pressure, open-ended conversation practice." },
];

export default function LandingPage() {
  return (
    <main className="min-h-screen bg-ink">
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <span className="font-display text-2xl italic text-paper">DialogAI</span>
        <div className="flex items-center gap-3">
          <Button variant="ghost" asChild>
            <Link href="/login">Log in</Link>
          </Button>
          <Button asChild>
            <Link href="/register">Start practicing</Link>
          </Button>
        </div>
      </nav>

      {/* Hero */}
      <section className="mx-auto max-w-6xl px-6 pt-16 pb-24">
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <div>
            <Badge variant="signal" className="mb-6">Real-time feedback</Badge>
            <h1 className="font-display text-5xl leading-[1.05] text-paper sm:text-6xl">
              Speak. <em className="italic text-signal">We&apos;ll catch</em> what you miss.
            </h1>
            <p className="mt-6 max-w-md text-lg text-slate">
              DialogAI listens, watches, and reads as you practice — then tells you about
              the filler words, the pace, and the eye contact you can&apos;t track yourself.
            </p>
            <div className="mt-8 flex items-center gap-4">
              <Button size="lg" asChild>
                <Link href="/register">Start practicing</Link>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <Link href="/login">I have an account</Link>
              </Button>
            </div>
          </div>

          <Card className="overflow-hidden">
            <CardContent className="p-8">
              <div className="flex items-center justify-between text-xs text-slate-dim font-data uppercase tracking-wide">
                <span>Session — live</span>
                <span className="flex items-center gap-1.5 text-flag">
                  <span className="h-1.5 w-1.5 rounded-full bg-flag" />
                  rec
                </span>
              </div>
              <Waveform className="mt-6 h-20" />
              <div className="mt-6 flex flex-wrap gap-2">
                <Badge variant="flag">3 filler words</Badge>
                <Badge variant="pulse">Eye contact: steady</Badge>
                <Badge variant="signal">Pace: 142 wpm</Badge>
              </div>
              <p className="mt-6 border-t border-ink-line pt-4 text-sm text-paper">
                &ldquo;Try explaining the second point a little further — it landed as vague.&rdquo;
              </p>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Pipeline — a real sequence, so numbering is honest here */}
      <section className="border-y border-ink-line bg-ink-raised/40">
        <div className="mx-auto max-w-6xl px-6 py-16">
          <h2 className="font-display text-3xl text-paper">From speaking to scoring, in one pass.</h2>
          <div className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {PIPELINE.map((p) => (
              <div key={p.step}>
                <span className="font-data text-sm text-signal">{p.step}</span>
                <h3 className="mt-2 font-display text-xl text-paper">{p.label}</h3>
                <p className="mt-2 text-sm text-slate">{p.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Scenarios */}
      <section className="mx-auto max-w-6xl px-6 py-20">
        <h2 className="font-display text-3xl text-paper">Pick a scenario, not a generic drill.</h2>
        <p className="mt-3 max-w-xl text-slate">
          Six practice modes, each tuned for what actually trips people up in that setting.
        </p>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SCENARIOS.map((s) => (
            <Link key={s.type} href={`/register?scenario=${s.type}`} className="block transition-transform hover:scale-[1.02]">
              <Card className="h-full cursor-pointer transition-all hover:border-signal/50 hover:shadow-lg hover:shadow-signal/10">
                <CardHeader>
                  <CardTitle className="text-lg">{s.name}</CardTitle>
                  <CardDescription>{s.detail}</CardDescription>
                </CardHeader>
              </Card>
            </Link>
          ))}
        </div>
      </section>

      <footer className="border-t border-ink-line px-6 py-8 text-center text-sm text-slate-dim">
        DialogAI — communication practice with real-time feedback.
      </footer>
    </main>
  );
}
