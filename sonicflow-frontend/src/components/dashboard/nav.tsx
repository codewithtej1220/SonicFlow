"use client";

import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { ChartNoAxesColumnIncreasing, House, LogOut, Shield, Target } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { Wordmark } from "@/components/sonicflow/identity";
import { ThemeToggle } from "@/components/sonicflow/theme-toggle";

const navigation = [
  { href: "/dashboard", label: "Practice", icon: House },
  { href: "/goals", label: "Goals", icon: Target },
  { href: "/analytics", label: "Progress", icon: ChartNoAxesColumnIncreasing },
];

export function DashboardNav() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const links = user?.role === "admin"
    ? [...navigation, { href: "/admin", label: "Admin", icon: Shield }]
    : navigation;

  return (
    <header className="sf-nav sticky top-0 z-30 border-b border-ink-line">
      <nav className="sf-shell grid min-h-[68px] grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 py-3 sm:grid-cols-[1fr_auto_1fr]" aria-label="Practice navigation">
        <Wordmark href="/dashboard" />
        <div className="col-span-2 row-start-2 flex flex-wrap items-center gap-2 sm:col-span-1 sm:row-start-auto">
          {links.map(({ href, label, icon: Icon }) => (
              <Link key={href} href={href} data-quill-tour={label.toLowerCase()} className="sf-chip" aria-current={pathname === href || pathname.startsWith(href + "/") ? "page" : undefined}>
              <Icon size={15} aria-hidden /> {label}
            </Link>
          ))}
        </div>
        <div className="col-start-2 row-start-1 flex items-center justify-end gap-2 sm:col-start-3">
          <ThemeToggle />
          <button type="button" data-quill-tour="logout" className="grid size-10 place-items-center rounded-full border border-ink-line hover:bg-ink-raised" title="Log out" aria-label="Log out" onClick={async () => { await logout(); router.push("/"); }}><LogOut size={16} /></button>
        </div>
      </nav>
    </header>
  );
}
