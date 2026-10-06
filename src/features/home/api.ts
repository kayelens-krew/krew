import { supabase } from "@/lib/supabase";
import type { EventLite } from "@/features/operations/api";

/** Real counts for the home cards. A null value means "not available" and hides the line. */
export interface HomeCounts {
  workers: number | null;
  available: number | null;
  needsConfirmation: number | null;
  pendingApplications: number | null;
  openProjects: number | null;
  staffingGaps: number | null;
  activeAssignments: number | null;
  pendingAccounts: number | null;
  recent: EventLite[];
  gaps: { requirement_id: string; project_id: string; project_name: string; skill_label: string; gap: number }[];
}

export async function loadHomeCounts(): Promise<HomeCounts> {
  if (!supabase) throw new Error("Supabase is not configured");
  const head = { count: "exact" as const, head: true };
  const [all, available, stale, apps, projects, gaps, active, recent, pending] = await Promise.all([
    supabase.from("workers").select("id", head).is("archived_at", null),
    supabase.from("worker_directory").select("id", head).is("archived_at", null)
      .eq("availability", "available").eq("needs_confirmation", false),
    supabase.from("worker_directory").select("id", head).eq("needs_confirmation", true),
    supabase.from("applications").select("id", head).in("status", ["new", "under_review"]),
    supabase.from("projects").select("id", head).is("archived_at", null).in("status", ["planned", "active", "on_hold"]),
    supabase.from("project_staffing").select("requirement_id, project_id, skill_label, gap, projects!inner(name, archived_at, status)")
      .gt("gap", 0).is("projects.archived_at", null).neq("projects.status", "completed").order("gap", { ascending: false }).limit(20),
    supabase.from("assignments").select("id", head).in("status", ["proposed", "confirmed", "deployed"]),
    supabase.from("events").select("id, occurred_at, actor_name, action, summary, details").order("occurred_at", { ascending: false }).limit(8),
    // Only Admins can read other profiles; for others this is simply 0 rows.
    supabase.from("profiles").select("id", head).eq("active", false),
  ]);
  for (const r of [all, available, stale, apps, projects, gaps, active, recent]) if (r.error) throw r.error;
  const gapRows = (gaps.data ?? []) as unknown as { requirement_id: string; project_id: string; skill_label: string; gap: number; projects: { name: string } }[];
  return {
    workers: all.count ?? 0,
    available: available.count ?? 0,
    needsConfirmation: stale.count ?? 0,
    pendingApplications: apps.count ?? 0,
    openProjects: projects.count ?? 0,
    staffingGaps: new Set(gapRows.map((g) => g.project_id)).size,
    activeAssignments: active.count ?? 0,
    pendingAccounts: pending.error ? null : pending.count ?? 0,
    recent: (recent.data ?? []) as EventLite[],
    gaps: gapRows.map((g) => ({ requirement_id: g.requirement_id, project_id: g.project_id, project_name: g.projects.name, skill_label: g.skill_label, gap: g.gap })),
  };
}
