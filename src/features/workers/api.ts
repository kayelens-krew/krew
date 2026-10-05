import { supabase } from "@/lib/supabase";
import { must } from "@/lib/errors";

export type Availability = "available" | "unavailable" | "inactive";

export interface SkillRef {
  id: string;
  label: string;
  primary?: boolean;
}

export interface WorkerRow {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  province: string | null;
  city: string | null;
  willing_to_travel: boolean;
  experience_years: number | null;
  availability: Availability;
  available_from: string | null;
  availability_confirmed_at: string | null;
  notes: string | null;
  archived_at: string | null;
  archived_reason: string | null;
  source_application_id: string | null;
  created_at: string;
  updated_at: string;
  skills: SkillRef[];
  skill_ids: string[];
  needs_confirmation: boolean;
  active_assignment: { id: string; status: "proposed" | "confirmed" | "deployed"; project_id: string; project_name: string; start_date: string } | null;
}

export interface WorkArea {
  id?: string;
  province: string;
  city: string | null;
}

export interface EventRow {
  id: number;
  occurred_at: string;
  actor_name: string | null;
  action: string;
  summary: string;
  details: Record<string, unknown>;
}

export const PAGE_SIZE = 25;

export const availabilityLabel: Record<Availability, string> = {
  available: "Available",
  unavailable: "Unavailable",
  inactive: "Inactive",
};

function db() {
  if (!supabase) throw new Error("Supabase is not configured");
  return supabase;
}

/** Escape LIKE wildcards so user input is matched literally. */
export const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export async function listSkills(): Promise<SkillRef[]> {
  return must(await db().from("skills").select("id, label").eq("active", true).order("label"));
}

export interface DirectoryFilters {
  q: string;
  skill: string;
  province: string;
  city: string;
  status: "" | Availability | "archived" | "needs_confirmation";
  page: number;
}

export async function listWorkers(f: DirectoryFilters) {
  let query = db().from("worker_directory").select("*", { count: "exact" });
  if (f.q.trim()) query = query.ilike("name_norm", `%${likeEscape(f.q.trim().toLowerCase())}%`);
  if (f.skill) query = query.contains("skill_ids", [f.skill]);
  if (f.province.trim()) query = query.ilike("province", likeEscape(f.province.trim()));
  if (f.city.trim()) query = query.ilike("city", likeEscape(f.city.trim()));
  if (f.status === "archived") query = query.not("archived_at", "is", null);
  else {
    query = query.is("archived_at", null);
    if (f.status === "needs_confirmation") query = query.eq("needs_confirmation", true);
    else if (f.status) query = query.eq("availability", f.status);
  }
  const from = f.page * PAGE_SIZE;
  const { data, count, error } = await query.order("full_name").range(from, from + PAGE_SIZE - 1);
  if (error) throw error;
  return { rows: (data ?? []) as WorkerRow[], total: count ?? 0 };
}

export async function getWorker(id: string) {
  const client = db();
  const [w, areas, events, sources] = await Promise.all([
    client.from("worker_directory").select("*").eq("id", id).maybeSingle(),
    client.from("worker_work_areas").select("id, province, city").eq("worker_id", id).order("province"),
    client.from("events").select("id, occurred_at, actor_name, action, summary, details")
      .eq("entity_type", "worker").eq("entity_id", id).order("occurred_at", { ascending: false }).limit(30),
    client.from("worker_intake_sources").select("id, original_text, message_date, parser_version, created_at")
      .eq("worker_id", id).order("created_at", { ascending: false }).limit(5),
  ]);
  return {
    worker: must(w) as WorkerRow | null,
    areas: must(areas) as WorkArea[],
    events: must(events) as EventRow[],
    sources: must(sources) as { id: string; original_text: string; message_date: string; parser_version: string; created_at: string }[],
  };
}

export interface WorkerDraft {
  full_name: string;
  phone: string;
  email: string;
  province: string;
  city: string;
  willing_to_travel: boolean;
  experience_years: string;
  availability: Availability;
  available_from: string;
  confirm_availability: boolean;
  notes: string;
  skill_ids: string[];
  primary_skill_id: string;
  areas: { province: string; city: string }[];
}

export const emptyDraft = (): WorkerDraft => ({
  full_name: "", phone: "", email: "", province: "", city: "", willing_to_travel: false, experience_years: "",
  availability: "available", available_from: "", confirm_availability: false, notes: "",
  skill_ids: [], primary_skill_id: "", areas: [],
});

export function draftFromWorker(w: WorkerRow, areas: WorkArea[]): WorkerDraft {
  return {
    full_name: w.full_name, phone: w.phone ?? "", email: w.email ?? "", province: w.province ?? "", city: w.city ?? "",
    willing_to_travel: w.willing_to_travel, experience_years: w.experience_years?.toString() ?? "",
    availability: w.availability, available_from: w.available_from ?? "", confirm_availability: false,
    notes: w.notes ?? "", skill_ids: w.skills.map((s) => s.id),
    primary_skill_id: w.skills.find((s) => s.primary)?.id ?? "",
    areas: areas.map((a) => ({ province: a.province, city: a.city ?? "" })),
  };
}

/** Parser source kept with a worker created from a pasted message. */
export interface IntakeSource {
  original_text: string;
  message_date: string;
  parser_version: string;
  evidence: Record<string, string>;
  warnings: { field: string; message: string }[];
}

export async function saveWorker(d: WorkerDraft, id?: string, expectedUpdatedAt?: string, source?: IntakeSource): Promise<string> {
  const res = await db().rpc("save_worker", {
    p_worker: {
      full_name: d.full_name, phone: d.phone, email: d.email, province: d.province, city: d.city,
      willing_to_travel: d.willing_to_travel, experience_years: d.experience_years.trim() || null,
      availability: d.availability, available_from: d.available_from || null,
      confirm_availability: d.confirm_availability, notes: d.notes,
    },
    p_skill_ids: d.skill_ids,
    p_primary_skill_id: d.primary_skill_id || d.skill_ids[0] || null,
    p_work_areas: d.areas.filter((a) => a.province.trim()),
    p_worker_id: id ?? null,
    p_expected_updated_at: expectedUpdatedAt ?? null,
    p_source: source ?? null,
  });
  return must(res) as string;
}

export interface DuplicateHit {
  id: string;
  full_name: string;
  city: string | null;
  province: string | null;
  reason: string;
}

export async function findDuplicates(name: string, phone: string, email: string, exclude?: string) {
  return must(await db().rpc("find_worker_duplicates", {
    p_name: name, p_phone: phone || null, p_email: email || null, p_exclude: exclude ?? null,
  })) as DuplicateHit[];
}

export async function archiveWorker(id: string, reason: string) {
  must(await db().rpc("archive_worker", { p_worker_id: id, p_reason: reason }));
}

export async function restoreWorker(id: string) {
  must(await db().rpc("restore_worker", { p_worker_id: id }));
}

export function placeText(w: { city: string | null; province: string | null }) {
  return [w.city, w.province].filter(Boolean).join(", ") || "Location not recorded";
}

export async function confirmAvailability(id: string, availability: Availability = "available", availableFrom: string | null = null) {
  must(await db().rpc("confirm_worker_availability", {
    p_worker_id: id, p_availability: availability, p_available_from: availableFrom,
  }));
}

export async function listSkillAliases() {
  return must(await db().from("skill_aliases").select("alias, skill_id, skills!inner(label, active)")
    .eq("skills.active", true)) as unknown as { alias: string; skill_id: string; skills: { label: string } }[];
}
