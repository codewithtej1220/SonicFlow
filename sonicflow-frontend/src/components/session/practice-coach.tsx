import { X } from "lucide-react";
import { AccountQuill } from "@/components/sonicflow/account-quill";
import type { CoachLanguage } from "@/lib/coach-language";
import { categoryMeta, severityStyle } from "@/lib/feedback-meta";
import type { CoachAlert } from "@/lib/live-coach";

export function PracticeCoach({ cue, onDismiss, inline = false, encouragement, language = "en" }: {
  cue?: CoachAlert;
  onDismiss?: (id: number) => void;
  inline?: boolean;
  encouragement?: string;
  language?: CoachLanguage;
}) {
  const Icon = cue ? categoryMeta(cue.category).icon : null;
  const tone = cue ? severityStyle(cue.severity) : undefined;
  const dismiss = cue && onDismiss;
  const tr = (en: string, hi: string) => (language === "hi" ? hi : en);

  return (
    <section lang={language} aria-label={tr("Quill, your practice coach", "क्विल, आपका अभ्यास कोच")} className={`flex items-end gap-2 sm:gap-3 ${inline ? "w-full justify-center" : "sf-floating-coach pointer-events-none fixed z-30"}`}>
      <div className={`sf-coach-bubble relative mb-3 min-w-0 max-w-xs rounded-2xl border border-ink-line bg-(--sf-bubble) py-3 pl-3 shadow-lg sm:mb-8 sm:pl-4 ${dismiss ? "pr-9" : "pr-3 sm:pr-4"}`}>
        <div role="status" aria-atomic="true">
          <p className={`flex items-start gap-1.5 text-sm font-semibold ${tone?.text ?? "text-signal"}`}>
            {Icon && <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />}
            {cue?.title ?? tr("You’ve got this!", "आप यह कर सकते हैं!")}
          </p>
          <p className="mt-1 text-xs leading-snug text-slate sm:text-sm">{cue?.message ?? encouragement ?? tr("Take it one thought at a time. I’m here with you.", "एक बार में एक ही बात कहें। मैं आपके साथ हूं।")}</p>
        </div>
        {cue && onDismiss && (
          <button type="button" onClick={() => onDismiss(cue.id)} className="pointer-events-auto absolute right-1 top-1 grid size-8 place-items-center rounded-lg text-slate hover:bg-ink-line hover:text-paper" aria-label={tr("Dismiss alert", "टिप बंद करें")}>
            <X size={16} aria-hidden />
          </button>
        )}
      </div>
      <AccountQuill cue={cue?.severity === "positive" ? undefined : cue} className="w-[clamp(6rem,25vw,10.5rem)] shrink-0 drop-shadow-lg" />
    </section>
  );
}
