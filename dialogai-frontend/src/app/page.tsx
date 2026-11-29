import Link from "next/link";
import { ArrowDown, ArrowRight, AudioLines, BarChart3, PanelsTopLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DotField, Quill, QuillStage, Wordmark } from "@/components/sonicflow/identity";
import { ThemeToggle } from "@/components/sonicflow/theme-toggle";
import { ReactiveHero } from "@/components/sonicflow/reactive-hero";
import { QuillStages } from "@/components/sonicflow/quill-stages";
import { WorkflowPreview } from "@/components/sonicflow/workflow-preview";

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
              <p className="sf-kicker sf-label-line">Your speaking practice space</p>
              <h1 className="sf-hero-title mt-5">Find your voice.<br /><em className="sf-heading-italic sf-hero-ink">Find your flow.</em></h1>
              <p className="mt-7 max-w-md text-base leading-relaxed text-slate sm:text-lg">Meet Quill, your speaking coach. Rehearse a seminar, an interview answer, or a video intro. Get live cues and one small thing to try on your next run.</p>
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
                <p className="mt-1 text-xs text-paper sm:text-sm">Tell me what you’re practising today.</p>
              </div>
            </QuillStage>
          </div>
        </ReactiveHero>

        <section id="how-it-works">
          <div className="sf-shell relative">
            <DotField className="right-0 top-0 h-12 w-20 sm:w-28" />
            <p className="sf-kicker sf-label-line">How it works</p>
            <h2 className="sf-section-title sf-heading-italic mt-3">From first words to a better second try.</h2>
            <WorkflowPreview />
          </div>
        </section>

        <section id="your-progress">
          <div className="sf-shell relative grid items-center gap-8 lg:grid-cols-[1fr_1fr] lg:gap-12">
            <DotField className="bottom-0 left-0 h-8 w-20 sm:-bottom-6 sm:w-28" />
            <div>
              <p className="sf-kicker sf-label-line">Your progress</p>
              <h2 className="sf-section-title sf-heading-italic mt-3">See the little things get easier.</h2>
              <p className="mt-4 max-w-lg leading-relaxed text-slate">Compare attempts by talk. See how often you use fillers, how fast you speak, and which skills are coming along. Short daily prompts make it easy to come back.</p>
              <div className="mt-6 flex flex-wrap items-center gap-2">
                <Button asChild variant="outline"><Link href="/register">Make your first goal <ArrowRight size={16} /></Link></Button>
                <Button asChild variant="ghost"><a href="#quill-stages">See Quill’s stages <ArrowDown size={16} /></a></Button>
              </div>
            </div>
            <div className="sf-panel sf-sky-panel grid gap-3 p-5 sm:p-7">
              {[{ icon: AudioLines, name: "Live coaching", text: "Transcript, pace and filler cues" }, { icon: BarChart3, name: "Attempt trends", text: "Track the same talk over time" }, { icon: PanelsTopLeft, name: "Quill’s growth", text: "Earn badges and see Quill evolve" }].map(({ icon: Icon, name, text }) => (
                <div key={name} className="sf-feature-row flex items-center gap-4 rounded-2xl border border-ink-line p-4">
                  <Icon className="shrink-0 text-signal" aria-hidden size={21} /><div><h3 className="sf-heading-italic">{name}</h3><p className="mt-1 text-sm text-slate">{text}</p></div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <div className="sf-shell"><QuillStages /></div>
      </main>

      <footer>
        <div className="sf-shell flex flex-wrap items-center justify-between gap-4 py-7">
          <Wordmark /><p className="text-sm text-slate">A friendly place to practise speaking.</p>
        </div>
      </footer>
    </>
  );
}
