import { Quill, QuillStage, Wordmark } from "@/components/sonicflow/identity";
import { ThemeToggle } from "@/components/sonicflow/theme-toggle";

export function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="sf-nav border-b border-ink-line"><nav aria-label="Main navigation" className="sf-shell flex min-h-[70px] items-center justify-between"><Wordmark /><ThemeToggle /></nav></header>
      <main className="sf-shell grid gap-6 py-8 lg:grid-cols-[1fr_.8fr] lg:items-stretch lg:py-13">
        <QuillStage className="hidden min-h-[490px] items-center justify-center px-8 lg:grid">
          <Quill className="mb-12 w-full max-w-[375px]" />
          <div className="sf-bubble absolute bottom-8 right-8 px-5 py-3"><p className="sf-handwritten text-3xl leading-none">Quill says</p><p className="mt-2 text-sm">Your first try can be as small as you like.</p></div>
        </QuillStage>
        <div className="mx-auto grid w-full max-w-lg items-center">{children}</div>
      </main>
    </>
  );
}
