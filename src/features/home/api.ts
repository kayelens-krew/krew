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
  recent: EventLite[];
  /** Every open requirement short of workers (most short first). */
  gaps: { requirement_id: string; project_id: string; project_name: string; skill_label: string; gap: number }[];
}

export async function loadHomeCounts(): Promise<HomeCounts> {
  if (!supabase) throw new Error("Supabase is not configured");
  const head = { count: "exact" as const, head: true };
  const [all, available, stale, apps, projects, gaps, active, recent] = await Promise.all([
    supabase.from("workers").select("id", head).is("archived_at", null),
    supabase.from("worker_directory").select("id", head).is("archived_at", null)
      .eq("availability", "available").eq("needs_confirmation", false),
    supabase.from("worker_directory").select("id", head).eq("needs_confirmation", true),
    supabase.from("applications").select("id", head).in("status", ["new", "under_review"]),
    supabase.from("projects").select("id", head).is("archived_at", null).in("status", ["planned", "active", "on_hold"]),
    supabase.from("project_staffing").select("requirement_id, project_id, skill_label, gap, projects!inner(name, archived_at, status)")
      .gt("gap", 0).is("projects.archived_at", null).neq("projects.status", "completed").order("gap", { ascending: false }).limit(1000),
    supabase.from("assignments").select("id", head).in("status", ["proposed", "confirmed", "deployed"]),
    supabase.from("events").select("id, occurred_at, actor_name, action, summary, details").order("occurred_at", { ascending: false }).limit(8),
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
    recent: (recent.data ?? []) as EventLite[],
    gaps: gapRows.map((g) => ({ requirement_id: g.requirement_id, project_id: g.project_id, project_name: g.projects.name, skill_label: g.skill_label, gap: g.gap })),
  };
}

/** One staffing need still short of workers, on a project the person owns or deploys to. */
export interface WorkerRequest {
  requirement_id: string;
  skill_id: string;
  skill_label: string;
  headcount: number;
  proposed: number;
  confirmed: number;
  deployed: number;
  completed: number;
  gap: number;
  /** When the owner (or an Admin) last set this need. */
  requested_at: string;
  project: { id: string; name: string; site_city: string | null; site_province: string | null; start_date: string | null };
}

/** Open worker requests on the given projects, oldest first so nothing waits too long. */
export async function loadWorkerRequests(projectIds: string[]): Promise<WorkerRequest[]> {
  if (!supabase) throw new Error("Supabase is not configured");
  if (projectIds.length === 0) return [];
  const [staffing, reqs] = await Promise.all([
    supabase.from("project_staffing")
      .select("requirement_id, skill_id, skill_label, headcount, proposed, confirmed, deployed, completed, gap, projects!inner(id, name, site_city, site_province, start_date, archived_at, status)")
      .in("project_id", projectIds).gt("gap", 0).is("projects.archived_at", null).neq("projects.status", "completed"),
    supabase.from("project_requirements").select("id, created_at, updated_at").in("project_id", projectIds),
  ]);
  if (staffing.error) throw staffing.error;
  if (reqs.error) throw reqs.error;
  const when = new Map((reqs.data ?? []).map((r) => [r.id as string, (r.updated_at ?? r.created_at) as string]));
  const rows = (staffing.data ?? []) as unknown as (Omit<WorkerRequest, "requested_at" | "project"> & { projects: WorkerRequest["project"] })[];
  return rows
    .map(({ projects, ...r }) => ({ ...r, project: projects, requested_at: when.get(r.requirement_id) ?? "" }))
    .sort((a, b) => a.requested_at.localeCompare(b.requested_at));
}
