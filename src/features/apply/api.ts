import { supabase } from "@/lib/supabase";
import { must } from "@/lib/errors";

function db() {
  if (!supabase) throw new Error("The app isn’t connected to its database.");
  return supabase;
}

/** What the public form needs: the link's project (if any) and the skills to pick from. */
export interface ApplyInfo {
  label: string;
  project: { name: string; city: string | null; province: string | null; start_date: string | null } | null;
  skills: { id: string; label: string }[];
  /** Skills the link's project is still short of, shown first. */
  needed: string[];
}

export interface ApplyAnswers {
  full_name: string;
  phone: string;
  email: string;
  province: string;
  city: string;
  /** One row per skill: which skill, and how many years they've done it. */
  skills: { skill_id: string; years: string }[];
  available_from: string;
  willing_to_travel: boolean;
  notes: string;
  /** Hidden from people; a bot that fills it in is ignored. */
  website: string;
}

export const emptyAnswers = (): ApplyAnswers => ({
  full_name: "", phone: "", email: "", province: "", city: "", skills: [],
  available_from: "", willing_to_travel: false, notes: "", website: "",
});

export async function getApplyInfo(token: string): Promise<ApplyInfo> {
  return must(await db().rpc("apply_link_info", { p_token: token })) as ApplyInfo;
}

/** Sends the form. `already` is true when this number applied in the last day. */
export async function submitApplication(token: string, answers: ApplyAnswers): Promise<{ ok: boolean; already?: boolean }> {
  const { skills, ...rest } = answers;
  const chosen = skills.filter((s) => s.skill_id);
  const p = {
    ...rest,
    skill_ids: chosen.map((s) => s.skill_id),
    skill_years: Object.fromEntries(chosen.filter((s) => s.years.trim()).map((s) => [s.skill_id, s.years.trim()])),
  };
  return must(await db().rpc("submit_application", { p_token: token, p })) as { ok: boolean; already?: boolean };
}

// ---------------------------------------------------------------------------
// Staff: making and sharing links
// ---------------------------------------------------------------------------
export interface ApplyLink {
  id: string;
  token: string;
  label: string;
  project_id: string | null;
  active: boolean;
  created_at: string;
  projects: { name: string } | null;
  /** Applications that came through this link. */
  applications: number;
}

export const applyUrl = (token: string) => `${window.location.origin}/apply/${token}`;

export async function listApplyLinks(projectId?: string): Promise<ApplyLink[]> {
  let q = db().from("apply_links").select("id, token, label, project_id, active, created_at, projects(name)")
    .order("active", { ascending: false }).order("created_at", { ascending: false });
  if (projectId) q = q.eq("project_id", projectId);
  const links = must(await q) as unknown as Omit<ApplyLink, "applications">[];
  if (links.length === 0) return [];
  const apps = must(await db().from("applications").select("apply_link_id").in("apply_link_id", links.map((l) => l.id))) as { apply_link_id: string }[];
  const count = new Map<string, number>();
  for (const a of apps) count.set(a.apply_link_id, (count.get(a.apply_link_id) ?? 0) + 1);
  return links.map((l) => ({ ...l, applications: count.get(l.id) ?? 0 }));
}

export async function createApplyLink(label: string, projectId: string | null) {
  return must(await db().from("apply_links").insert({ label: label.trim(), project_id: projectId }).select("id, token").single()) as { id: string; token: string };
}

export async function setApplyLinkActive(id: string, active: boolean) {
  must(await db().from("apply_links").update({ active }).eq("id", id).select("id").single());
}
