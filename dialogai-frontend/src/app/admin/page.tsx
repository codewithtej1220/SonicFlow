"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { useAuth } from "@/components/auth/auth-provider";
import { ProtectedRoute } from "@/components/auth/protected-route";
import { DashboardNav } from "@/components/dashboard/nav";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminApi } from "@/lib/api";
import type { User, CommunicationSession } from "@/lib/types";
import { useRouter } from "next/navigation";

type AdminTab = "overview" | "users" | "sessions";

export default function AdminDashboardPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<AdminTab>("overview");
  const [users, setUsers] = useState<User[]>([]);
  const [sessions, setSessions] = useState<CommunicationSession[]>([]);
  const [health, setHealth] = useState<{ status: string; counts: Record<string, number> } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [userSearch, setUserSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  // Redirect non-admins
  useEffect(() => {
    if (user && user.role !== "admin") {
      router.replace("/dashboard");
    }
  }, [user, router]);

  useEffect(() => {
    async function load() {
      setIsLoading(true);
      try {
        const [u, s, h] = await Promise.all([
          adminApi.listUsers(),
          adminApi.listSessions(),
          adminApi.health(),
        ]);
        setUsers(u);
        setSessions(s);
        setHealth(h);
      } catch {
        setError("Failed to load admin data. Make sure you have admin privileges.");
      } finally {
        setIsLoading(false);
      }
    }
    if (user?.role === "admin") load();
  }, [user]);

  async function handleDeactivate(userId: string) {
    setActionLoading(userId);
    try {
      await adminApi.deactivateUser(userId);
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, is_active: false } : u))
      );
    } catch {
      setError("Failed to deactivate user.");
    } finally {
      setActionLoading(null);
    }
  }

  async function handleActivate(userId: string) {
    setActionLoading(userId);
    try {
      await adminApi.activateUser(userId);
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, is_active: true } : u))
      );
    } catch {
      setError("Failed to activate user.");
    } finally {
      setActionLoading(null);
    }
  }

  const filteredUsers = users.filter(
    (u) =>
      u.email.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.full_name.toLowerCase().includes(userSearch.toLowerCase())
  );

  const TABS: { id: AdminTab; label: string }[] = [
    { id: "overview", label: "Overview" },
    { id: "users", label: `Users (${users.length})` },
    { id: "sessions", label: `Sessions (${sessions.length})` },
  ];

  return (
    <ProtectedRoute>
      <div className="min-h-screen bg-ink">
        <DashboardNav />

        <div className="mx-auto max-w-6xl px-6 py-10">
          {/* Header */}
          <div className="mb-8">
            <div className="flex items-center gap-3">
              <h1 className="font-display text-3xl text-paper">Admin</h1>
              <Badge variant="signal">System</Badge>
            </div>
            <p className="mt-1 text-sm text-slate">
              User management, session visibility, and system health.
            </p>
          </div>

          {error && (
            <div className="mb-6 rounded-xl border border-flag/30 bg-flag/10 px-5 py-4 text-sm text-flag">
              {error}
            </div>
          )}

          {/* Tab bar */}
          <div className="mb-6 flex gap-1 border-b border-ink-line">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`px-4 py-2.5 text-sm font-medium transition-colors ${
                  tab === t.id
                    ? "border-b-2 border-signal text-paper -mb-px"
                    : "text-slate hover:text-paper"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {isLoading && (
            <p className="text-sm text-slate-dim">Loading admin data…</p>
          )}

          {!isLoading && (
            <>
              {/* ---- OVERVIEW TAB ---- */}
              {tab === "overview" && health && (
                <div className="flex flex-col gap-6">
                  {/* Health status */}
                  <div className="flex items-center gap-3">
                    <span className={`h-2.5 w-2.5 rounded-full ${health.status === "ok" ? "bg-pulse" : "bg-flag"}`} />
                    <span className="font-data text-sm text-paper capitalize">{health.status}</span>
                  </div>

                  {/* Stats grid */}
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
                    {Object.entries(health.counts).map(([key, val], i) => (
                      <motion.div
                        key={key}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: i * 0.05 }}
                      >
                        <Card>
                          <CardContent className="flex flex-col items-center py-5">
                            <span className="font-data text-3xl text-paper">{val}</span>
                            <span className="mt-1 font-data text-[10px] uppercase tracking-widest text-slate-dim text-center">
                              {key.replace(/_/g, " ")}
                            </span>
                          </CardContent>
                        </Card>
                      </motion.div>
                    ))}
                  </div>

                  {/* Recent activity */}
                  <Card>
                    <CardHeader><CardTitle>Recent sessions</CardTitle></CardHeader>
                    <CardContent>
                      <div className="flex flex-col divide-y divide-ink-line">
                        {sessions.slice(0, 8).map((s) => (
                          <div key={s.id} className="flex items-center justify-between py-3">
                            <div className="flex items-center gap-3">
                              <Badge variant={s.status === "active" ? "signal" : s.status === "completed" ? "pulse" : "default"}>
                                {s.status}
                              </Badge>
                              <span className="font-data text-xs text-slate-dim">{s.id.slice(0, 8)}…</span>
                            </div>
                            <span className="text-xs text-slate-dim">
                              {new Date(s.created_at).toLocaleDateString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                </div>
              )}

              {/* ---- USERS TAB ---- */}
              {tab === "users" && (
                <div className="flex flex-col gap-4">
                  <div className="flex items-center gap-3">
                    <Input
                      placeholder="Search by name or email…"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      className="max-w-xs"
                    />
                    <span className="text-sm text-slate-dim">
                      {filteredUsers.length} of {users.length}
                    </span>
                  </div>

                  <Card>
                    <div className="divide-y divide-ink-line">
                      {filteredUsers.map((u, i) => (
                        <motion.div
                          key={u.id}
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          transition={{ delay: i * 0.03 }}
                          className="flex items-center justify-between px-6 py-4"
                        >
                          <div className="flex items-center gap-4">
                            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-ink-line font-data text-sm text-paper">
                              {u.full_name.charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <p className="text-sm font-medium text-paper">{u.full_name}</p>
                              <p className="font-data text-xs text-slate-dim">{u.email}</p>
                            </div>
                          </div>

                          <div className="flex items-center gap-3">
                            <Badge variant={u.role === "admin" ? "signal" : "default"}>
                              {u.role}
                            </Badge>
                            <Badge variant={u.is_active ? "pulse" : "flag"}>
                              {u.is_active ? "active" : "inactive"}
                            </Badge>
                            {u.id !== user?.id && (
                              u.is_active ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={actionLoading === u.id}
                                  onClick={() => handleDeactivate(u.id)}
                                >
                                  {actionLoading === u.id ? "…" : "Deactivate"}
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  disabled={actionLoading === u.id}
                                  onClick={() => handleActivate(u.id)}
                                >
                                  {actionLoading === u.id ? "…" : "Activate"}
                                </Button>
                              )
                            )}
                          </div>
                        </motion.div>
                      ))}

                      {filteredUsers.length === 0 && (
                        <p className="px-6 py-8 text-center text-sm text-slate-dim">
                          No users match your search.
                        </p>
                      )}
                    </div>
                  </Card>
                </div>
              )}

              {/* ---- SESSIONS TAB ---- */}
              {tab === "sessions" && (
                <Card>
                  <CardHeader>
                    <CardTitle>All sessions</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="divide-y divide-ink-line">
                      {sessions.map((s, i) => (
                        <motion.div
                          key={s.id}
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          transition={{ delay: i * 0.025 }}
                          className="flex items-center justify-between py-3"
                        >
                          <div className="flex items-center gap-4">
                            <Badge
                              variant={
                                s.status === "active"
                                  ? "signal"
                                  : s.status === "completed"
                                  ? "pulse"
                                  : "default"
                              }
                            >
                              {s.status}
                            </Badge>
                            <div>
                              <p className="font-data text-xs text-paper">{s.id.slice(0, 12)}…</p>
                              <p className="text-xs text-slate-dim">
                                {new Date(s.created_at).toLocaleString()}
                                {s.duration_seconds !== null &&
                                  ` · ${Math.floor(s.duration_seconds / 60)}m ${s.duration_seconds % 60}s`}
                              </p>
                            </div>
                          </div>
                          {s.status === "completed" && (
                            <Button size="sm" variant="outline" asChild>
                              <Link href={`/analytics/${s.id}`}>Analytics</Link>
                            </Button>
                          )}
                        </motion.div>
                      ))}

                      {sessions.length === 0 && (
                        <p className="py-8 text-center text-sm text-slate-dim">
                          No sessions recorded yet.
                        </p>
                      )}
                    </div>
                  </CardContent>
                </Card>
              )}
            </>
          )}
        </div>
      </div>
    </ProtectedRoute>
  );
}
