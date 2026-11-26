import { supabase } from "@/lib/supabase";
import { must } from "@/lib/errors";

export type Availability = "available" | "unavailable" | "inactive";

export interface SkillRef {
  id: string;
  label: string;
  primary?: boolean;
  /** Years in this skill, when known. */
  years?: number | null;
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
  daily_rate: number | null;
  has_own_tools: boolean;
  languages: string[];
  certifications: Certification[];
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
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

export interface Certification {
  name: string;
  expires_on: string | null;
}

/** Languages offered as quick picks; any other language can be typed. */
export const COMMON_LANGUAGES = [
  "Tagalog", "English", "Cebuano", "Ilocano", "Hiligaynon", "Bikol", "Waray", "Kapampangan", "Pangasinan",
];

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

export type DirectorySort = "" | "experience" | "confirmed" | "rate";

export interface DirectoryFilters {
  q: string;
  /** Comma-separated skill ids; a worker must have all of them. */
  skill: string;
  province: string;
  city: string;
  /** "1" also matches workers whose preferred work areas include the province. */
  areas: string;
  status: "" | Availability | "archived" | "needs_confirmation";
  /** Minimum years of experience. */
  exp: string;
  travel: string;
  /** Available on or before this date (YYYY-MM-DD). */
  by: string;
  contact: string;
  assigned: "" | "free" | "assigned";
  /** Maximum expected daily rate. */
  rate: string;
  tools: string;
  cert: string;
  lang: string;
  sort: DirectorySort;
  page: number;
}

export const noFilters: DirectoryFilters = {
  q: "", skill: "", province: "", city: "", areas: "", status: "", exp: "", travel: "", by: "", contact: "",
  assigned: "", rate: "", tools: "", cert: "", lang: "", sort: "", page: 0,
};

/** Strip characters PostgREST treats as syntax inside or() filters. */
const orValue = (s: string) => s.replace(/["\\,(){}]/g, "").trim().toLowerCase();

export async function listWorkers(f: DirectoryFilters) {
  let query = db().from("worker_directory").select("*", { count: "exact" });
  if (f.q.trim()) query = query.ilike("name_norm", `%${likeEscape(f.q.trim().toLowerCase())}%`);
  const skillIds = f.skill.split(",").filter(Boolean);
  if (skillIds.length) query = query.contains("skill_ids", skillIds);
  const province = orValue(f.province);
  if (province && f.areas) query = query.or(`province_norm.eq."${province}",area_provinces.cs.{"${province}"}`);
  else if (f.province.trim()) query = query.ilike("province", likeEscape(f.province.trim()));
  if (f.city.trim()) query = query.ilike("city", likeEscape(f.city.trim()));
  if (f.status === "archived") query = query.not("archived_at", "is", null);
  else {
    query = query.is("archived_at", null);
    if (f.status === "needs_confirmation") query = query.eq("needs_confirmation", true);
    else if (f.status) query = query.eq("availability", f.status);
  }
  const exp = Number(f.exp);
  if (f.exp && Number.isFinite(exp)) query = query.gte("experience_years", exp);
  if (f.travel) query = query.eq("willing_to_travel", true);
  if (f.by) query = query.eq("availability", "available").lte("ready_date", f.by);
  if (f.contact) query = query.eq("has_contact", true);
  if (f.assigned) query = query.eq("is_assigned", f.assigned === "assigned");
  const rate = Number(f.rate);
  if (f.rate && Number.isFinite(rate)) query = query.lte("daily_rate", rate);
  if (f.tools) query = query.eq("has_own_tools", true);
  if (f.cert.trim()) query = query.ilike("valid_certifications", `%${likeEscape(f.cert.trim().toLowerCase())}%`);
  if (f.lang) query = query.contains("languages", [f.lang]);

  if (f.sort === "experience") query = query.order("experience_years", { ascending: false, nullsFirst: false });
  else if (f.sort === "confirmed") query = query.order("availability_confirmed_at", { ascending: false, nullsFirst: false });
  else if (f.sort === "rate") query = query.order("daily_rate", { ascending: true, nullsFirst: false });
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
  /** Years per chosen skill, by skill id ("" when not known). */
  skill_years: Record<string, string>;
  areas: { province: string; city: string }[];
  daily_rate: string;
  has_own_tools: boolean;
  languages: string[];
  certifications: { name: string; expires_on: string }[];
  emergency_contact_name: string;
  emergency_contact_phone: string;
}

export const emptyDraft = (): WorkerDraft => ({
  full_name: "", phone: "", email: "", province: "", city: "", willing_to_travel: false, experience_years: "",
  availability: "available", available_from: "", confirm_availability: false, notes: "",
  skill_ids: [], primary_skill_id: "", skill_years: {}, areas: [],
  daily_rate: "", has_own_tools: false, languages: [], certifications: [], emergency_contact_name: "", emergency_contact_phone: "",
});

export function draftFromWorker(w: WorkerRow, areas: WorkArea[]): WorkerDraft {
  return {
    full_name: w.full_name, phone: w.phone ?? "", email: w.email ?? "", province: w.province ?? "", city: w.city ?? "",
    willing_to_travel: w.willing_to_travel, experience_years: w.experience_years?.toString() ?? "",
    availability: w.availability, available_from: w.available_from ?? "", confirm_availability: false,
    notes: w.notes ?? "", skill_ids: w.skills.map((s) => s.id),
    primary_skill_id: w.skills.find((s) => s.primary)?.id ?? "",
    skill_years: Object.fromEntries(w.skills.filter((s) => s.years != null).map((s) => [s.id, String(s.years)])),
    areas: areas.map((a) => ({ province: a.province, city: a.city ?? "" })),
    daily_rate: w.daily_rate?.toString() ?? "", has_own_tools: w.has_own_tools, languages: w.languages ?? [],
    certifications: (w.certifications ?? []).map((c) => ({ name: c.name, expires_on: c.expires_on ?? "" })),
    emergency_contact_name: w.emergency_contact_name ?? "", emergency_contact_phone: w.emergency_contact_phone ?? "",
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
      daily_rate: d.daily_rate.trim() || null, has_own_tools: d.has_own_tools, languages: d.languages,
      certifications: d.certifications.filter((c) => c.name.trim()).map((c) => ({ name: c.name.trim(), expires_on: c.expires_on || null })),
      emergency_contact_name: d.emergency_contact_name, emergency_contact_phone: d.emergency_contact_phone,
      skill_years: Object.fromEntries(d.skill_ids.filter((id) => (d.skill_years[id] ?? "").trim()).map((id) => [id, d.skill_years[id].trim()])),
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
