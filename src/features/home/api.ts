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
  const [all, available, stale] = await Promise.all([
    supabase.from("workers").select("id", head).is("archived_at", null),
    supabase.from("worker_directory").select("id", head).is("archived_at", null)
      .eq("availability", "available").eq("needs_confirmation", false),
    supabase.from("worker_directory").select("id", head).eq("needs_confirmation", true),
  ]);
  for (const r of [all, available, stale]) if (r.error) throw r.error;
  return {
    workers: all.count ?? 0,
    available: available.count ?? 0,
    needsConfirmation: stale.count ?? 0,
    pendingApplications: null,
    openProjects: null,
    staffingGaps: null,
    activeAssignments: null,
    pendingAccounts: null,
  };
}
