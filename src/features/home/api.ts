import { supabase } from "@/lib/supabase";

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
}

export async function loadHomeCounts(): Promise<HomeCounts> {
  if (!supabase) throw new Error("Supabase is not configured");
  const head = { count: "exact" as const, head: true };
  const [all, available, stale, apps, projects, gaps, active] = await Promise.all([
    supabase.from("workers").select("id", head).is("archived_at", null),
    supabase.from("worker_directory").select("id", head).is("archived_at", null)
      .eq("availability", "available").eq("needs_confirmation", false),
    supabase.from("worker_directory").select("id", head).eq("needs_confirmation", true),
    supabase.from("applications").select("id", head).in("status", ["new", "under_review"]),
    supabase.from("projects").select("id", head).is("archived_at", null).in("status", ["planned", "active", "on_hold"]),
    supabase.from("project_staffing").select("project_id, gap, projects!inner(archived_at)").gt("gap", 0).is("projects.archived_at", null),
    supabase.from("assignments").select("id", head).in("status", ["proposed", "confirmed", "deployed"]),
  ]);
  for (const r of [all, available, stale, apps, projects, gaps, active]) if (r.error) throw r.error;
  return {
    workers: all.count ?? 0,
    available: available.count ?? 0,
    needsConfirmation: stale.count ?? 0,
    pendingApplications: apps.count ?? 0,
    openProjects: projects.count ?? 0,
    staffingGaps: new Set((gaps.data ?? []).map((g: { project_id: string }) => g.project_id)).size,
    activeAssignments: active.count ?? 0,
    pendingAccounts: null,
  };
}
