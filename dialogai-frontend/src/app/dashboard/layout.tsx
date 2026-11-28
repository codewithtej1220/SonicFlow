import { ProtectedRoute } from "@/components/auth/protected-route";
import { DashboardNav } from "@/components/dashboard/nav";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute>
      <div className="min-h-screen bg-ink">
        <DashboardNav />
        <div className="mx-auto max-w-6xl px-6 py-10">{children}</div>
      </div>
    </ProtectedRoute>
  );
}
