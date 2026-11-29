import { ProtectedRoute } from "@/components/auth/protected-route";
import { DashboardNav } from "@/components/dashboard/nav";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute>
      <div className="min-h-screen">
        <DashboardNav />
        <div className="sf-shell py-8 lg:py-12">{children}</div>
      </div>
    </ProtectedRoute>
  );
}
