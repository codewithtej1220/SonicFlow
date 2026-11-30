import { Check, LockKeyhole } from "lucide-react";
import { Quill } from "@/components/sonicflow/quill";
import { quillGrowth, quillStages } from "@/lib/quill";

export function QuillStages({ runs }: { runs?: number }) {
  const currentStage = runs == null ? undefined : quillGrowth(runs).stage;

  return (
    <section id="quill-stages" aria-labelledby="quill-stages-title">
      <h2 id="quill-stages-title" className="sf-section-title sf-heading-italic">Quill’s five stages</h2>
      <p className="mt-3 text-sm leading-relaxed text-slate">Quill grows as you complete practice runs and get feedback.</p>

      <ol className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 lg:gap-4">
        {quillStages.map(({ name, runs: threshold }, index) => {
          const stage = index + 1;
          const current = stage === currentStage;
          const unlocked = currentStage !== undefined && stage < currentStage;

          return (
            <li key={name} aria-current={current ? "step" : undefined} className="sf-stage-tile min-w-0 p-2.5 sm:p-3">
              <div className="sf-stage-tile-art flex flex-col rounded-xl px-2 pb-1 pt-2 sm:px-2.5">
                <p className="sf-kicker">Stage {stage}</p>
                <Quill stage={stage} className="mx-auto w-full max-w-44" />
              </div>
              <div className="px-1 pb-1 pt-2.5">
                <h3 className="text-base leading-tight sm:text-lg">{name}</h3>
                <p className="mt-1.5 text-xs text-slate">{threshold === 0 ? "Before your first run" : `${threshold} analysed ${threshold === 1 ? "run" : "runs"}`}</p>
                {currentStage !== undefined && (
                  <p className={`mt-2 flex items-center gap-1.5 text-xs ${current || unlocked ? "font-semibold text-signal" : "text-slate"}`}>
                    {current || unlocked ? <Check size={13} aria-hidden /> : <LockKeyhole size={12} aria-hidden />}
                    {current ? "Current stage" : unlocked ? "Unlocked" : "Locked"}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
