import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDown, ArrowRight, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DotField, Quill, QuillStage, Wordmark } from "@/components/sonicflow/identity";
import { ThemeToggle } from "@/components/sonicflow/theme-toggle";
import { ReactiveHero } from "@/components/sonicflow/reactive-hero";
import { QuillStages } from "@/components/sonicflow/quill-stages";
import { WorkflowPreview } from "@/components/sonicflow/workflow-preview";
import { XP_BY_DIFFICULTY } from "@/lib/scenarios";

export const metadata: Metadata = {
  title: "SonicFlow | English speaking practice made for India",
  description: "Build confidence in spoken English one sentence at a time. Dictate your goal in your home language with Wispr Flow, practise with Quill, and earn XP for every analysed run.",
};

export default function LandingPage() {
  return (
    <>
      <header className="sf-nav sticky top-0 z-30">
        <nav className="sf-shell flex min-h-[72px] items-center justify-between gap-4" aria-label="Main navigation">
          <Wordmark />
          <div className="hidden items-center gap-8 text-sm text-slate md:flex">
            <a href="#how-it-works" className="sf-heading-italic hover:text-paper">How it works</a>
            <a href="#your-progress" className="sf-heading-italic hover:text-paper">Your progress</a>
          </div>
          <div className="flex items-center gap-2 sm:gap-4">
            <ThemeToggle />
            <Link href="/login" className="px-1 text-sm font-semibold hover:text-signal sm:px-2">Log in</Link>
            <Button asChild className="hidden px-5 sm:inline-flex"><Link href="/register">Get started <ArrowRight size={16} /></Link></Button>
          </div>
        </nav>
      </header>

      <main className="sf-landing">
        <ReactiveHero>
          <div className="sf-shell relative grid items-center gap-10 py-12 md:py-18 lg:min-h-[610px] lg:grid-cols-[1fr_1.04fr] lg:gap-12 lg:py-14">
            <DotField className="bottom-0 left-0 h-8 w-24 xl:bottom-4" />
            <div>
              <p className="sf-kicker sf-label-line">Speaking practice made for India</p>
              <h1 className="sf-hero-title mt-5">Find your voice.<br /><em className="sf-heading-italic sf-hero-ink">Find your flow.</em></h1>
              <p className="mt-7 max-w-md text-base leading-relaxed text-slate sm:text-lg">Learn spoken English one sentence at a time, even if you’re just starting. With Quill, practise for class, job interviews, and everyday conversations.</p>
              <p className="mt-3 max-w-md text-sm font-semibold text-paper">Start in the language you speak at home. Dictate your goal right here in any language Wispr Flow supports, or type it in your own words.</p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Button asChild size="lg" className="px-6"><Link href="/register">Start practising <ArrowRight size={18} /></Link></Button>
                <Button asChild size="lg" variant="outline" className="px-5"><a href="#how-it-works" className="sf-heading-italic">See how it works <ArrowDown size={17} /></a></Button>
              </div>
            </div>
            <QuillStage className="sf-hero-stage flex min-h-[360px] flex-col items-center justify-center sm:min-h-[470px]">
              <div className="absolute left-5 top-5 rounded-full border border-ink-line bg-ink/80 px-3 py-1.5 text-[11px] text-slate sm:left-7 sm:top-7">Meet Quill</div>
              <Quill className="relative -mt-8 w-[76%] max-w-[410px] sm:-mt-3" />
              <div className="sf-bubble absolute bottom-5 right-5 max-w-[66%] px-4 py-2.5 shadow-xl sm:bottom-7 sm:right-7 sm:px-5">
                <p className="sf-handwritten text-2xl leading-none">Quill says</p>
                <p className="mt-1 text-xs text-paper sm:text-sm">Tell me what you want to say. We’ll start there.</p>
              </div>
            </QuillStage>
          </div>
        </ReactiveHero>

        <section id="how-it-works">
          <div className="sf-shell relative">
            <DotField className="right-0 top-0 h-12 w-20 sm:w-28" />
            <p className="sf-kicker sf-label-line">How it works</p>
            <h2 className="sf-section-title sf-heading-italic mt-3">Start with what you want to say.</h2>
            <p className="mt-4 max-w-2xl leading-relaxed text-slate">Imagine you have a college seminar coming up. This example starts with a goal in Hinglish, then shows how to try one simple sentence in English and use a tip from Quill on your next run.</p>
            <WorkflowPreview />
            <p className="mt-5 max-w-2xl text-sm leading-relaxed text-slate">Skills like organising your ideas, slowing down, and pausing between points help you communicate more clearly in English and in the language you use at home.</p>
            <Button asChild variant="outline" className="mt-4"><Link href="/demo">Try a demo with Quill <ArrowRight size={16} /></Link></Button>
          </div>
        </section>

        <section id="your-progress">
          <div className="sf-shell relative grid items-center gap-8 lg:grid-cols-[1fr_1fr] lg:gap-12">
            <div>
              <p className="sf-kicker sf-label-line">Your progress</p>
              <h2 className="sf-section-title sf-heading-italic mt-3">How you earn XP</h2>
              <p className="mt-4 max-w-lg leading-relaxed text-slate">XP means experience points. Every practice run that Quill analyses earns the full XP for its difficulty, at any score. Repeat a scenario whenever you want to work on the same skill.</p>
              <p className="mt-3 max-w-lg text-sm leading-relaxed text-slate">Your dashboard shows your total XP and the points you’ve earned for each saved goal. Quill unlocks new looks as you finish more analysed runs.</p>
              <div className="mt-6 flex flex-wrap items-center gap-2">
                <Button asChild variant="outline"><Link href="/register">Make your first goal <ArrowRight size={16} /></Link></Button>
                <Button asChild variant="ghost"><a href="#quill-stages">See Quill’s stages <ArrowDown size={16} /></a></Button>
              </div>
            </div>
            <div className="sf-panel sf-sky-panel p-5 sm:p-7">
              <div className="flex items-center justify-between gap-4">
                <h3 className="flex items-center gap-2 text-xl"><Zap size={20} className="shrink-0 text-signal" aria-hidden /> XP per analysed run</h3>
                <span className="relative hidden h-6 w-[72px] shrink-0 sm:block" aria-hidden="true">
                  <DotField className="inset-0" />
                </span>
              </div>
              <dl className="mt-4 grid gap-2.5">
                {Object.entries(XP_BY_DIFFICULTY).map(([difficulty, xp]) => (
                  <div key={difficulty} className="sf-feature-row flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-ink-line px-4 py-3">
                    <dt className="text-sm font-medium">{difficulty}</dt>
                    <dd className="font-semibold text-signal">+{xp} XP</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </section>

        <div className="sf-shell"><QuillStages /></div>
      </main>

      <footer>
        <div className="sf-shell flex flex-wrap items-center justify-between gap-4 py-7">
          <Wordmark /><p className="text-sm text-slate">Speaking practice for learners across India.</p>
        </div>
      </footer>
    </>
  );
}
