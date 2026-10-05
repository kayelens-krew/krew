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
  const { count, error } = await supabase.from("workers")
    .select("id", { count: "exact", head: true }).is("archived_at", null);
  if (error) throw error;
  return {
    workers: count ?? 0,
    available: null,
    needsConfirmation: null,
    pendingApplications: null,
    openProjects: null,
    staffingGaps: null,
    activeAssignments: null,
    pendingAccounts: null,
  };
}
