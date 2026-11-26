import { supabase } from "@/lib/supabase";
import { must } from "@/lib/errors";
import { likeEscape, type SkillRef } from "@/features/workers/api";

function db() {
  if (!supabase) throw new Error("Supabase is not configured");
  return supabase;
}

// ---------------------------------------------------------------------------
// Applications
// ---------------------------------------------------------------------------
export type ApplicationStatus = "new" | "under_review" | "approved" | "rejected";

export const applicationStatusLabel: Record<ApplicationStatus, string> = {
  new: "New", under_review: "Under review", approved: "Approved", rejected: "Rejected",
};

export interface Application {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  province: string | null;
  city: string | null;
  skill_ids: string[];
  experience_years: number | null;
  willing_to_travel: boolean;
  available_from: string | null;
  availability_note: string | null;
  notes: string | null;
  original_message: string | null;
  message_date: string | null;
  parser_version: string | null;
  parser_warnings: { field: string; message: string }[];
  status: ApplicationStatus;
  decided_at: string | null;
  decision_note: string | null;
  worker_id: string | null;
  /** Years per skill, by skill id. */
  skill_years: Record<string, number | string>;
  /** Set when the worker applied through an apply link. */
  apply_link_id: string | null;
  project_id: string | null;
  apply_links?: { label: string } | null;
  projects?: { name: string } | null;
  created_at: string;
  updated_at: string;
}

/** "review" is everything still waiting for a decision (New and Under review), oldest first. */
export async function listApplications(status: ApplicationStatus | "review" | "all", q: string, page: number, pageSize = 25) {
  let query = db().from("applications").select("*", { count: "exact" });
  if (status === "review") query = query.in("status", ["new", "under_review"]);
  else if (status !== "all") query = query.eq("status", status);
  if (q.trim()) query = query.ilike("full_name", `%${likeEscape(q.trim())}%`);
  const from = page * pageSize;
  const { data, count, error } = await query.order("created_at", { ascending: status === "review" }).range(from, from + pageSize - 1);
  if (error) throw error;
  return { rows: (data ?? []) as Application[], total: count ?? 0 };
}

export async function applicationCounts() {
  const head = { count: "exact" as const, head: true };
  const statuses: ApplicationStatus[] = ["new", "under_review", "approved", "rejected"];
  const res = await Promise.all(statuses.map((s) => db().from("applications").select("id", head).eq("status", s)));
  const out = {} as Record<ApplicationStatus, number>;
  res.forEach((r, i) => { if (r.error) throw r.error; out[statuses[i]] = r.count ?? 0; });
  return out;
}

export async function getApplication(id: string) {
  const [app, events] = await Promise.all([
    db().from("applications").select("*, apply_links(label), projects(name)").eq("id", id).maybeSingle(),
    db().from("events").select("id, occurred_at, actor_name, action, summary, details")
      .eq("entity_type", "application").eq("entity_id", id).order("occurred_at", { ascending: false }),
  ]);
  return { app: must(app) as Application | null, events: must(events) as EventLite[] };
}

export interface ApplicationDraft {
  full_name: string; phone: string; email: string; province: string; city: string; skill_ids: string[];
  /** Years per chosen skill, by skill id. */
  skill_years: Record<string, string>;
  experience_years: string; willing_to_travel: boolean; available_from: string; availability_note: string; notes: string;
}

export const emptyApplication = (): ApplicationDraft => ({
  full_name: "", phone: "", email: "", province: "", city: "", skill_ids: [], skill_years: {}, experience_years: "",
  willing_to_travel: false, available_from: "", availability_note: "", notes: "",
});

const nul = (s: string) => (s.trim() ? s.trim() : null);

function applicationRow(d: ApplicationDraft) {
  return {
    full_name: d.full_name.trim(), phone: nul(d.phone), email: nul(d.email), province: nul(d.province), city: nul(d.city),
    skill_ids: d.skill_ids,
    skill_years: Object.fromEntries(d.skill_ids.filter((id) => (d.skill_years[id] ?? "").trim()).map((id) => [id, Number(d.skill_years[id])])),
    experience_years: d.experience_years.trim() ? Number(d.experience_years) : null,
    willing_to_travel: d.willing_to_travel, available_from: d.available_from || null,
    availability_note: nul(d.availability_note), notes: nul(d.notes),
  };
}

export async function createApplication(d: ApplicationDraft, source?: {
  original_message: string; message_date: string; parser_version: string; parser_warnings: unknown[];
}) {
  const res = await db().from("applications").insert({ ...applicationRow(d), ...source }).select("id").single();
  return must(res).id as string;
}

export async function updateApplication(id: string, d: ApplicationDraft) {
  must(await db().from("applications").update(applicationRow(d)).eq("id", id));
}

export async function startReview(id: string) {
  must(await db().from("applications").update({ status: "under_review" }).eq("id", id));
}

export async function approveApplication(id: string, note: string) {
  return must(await db().rpc("approve_application", { p_application_id: id, p_note: note || null })) as
    { worker_id: string; already_approved: boolean };
}

export async function rejectApplication(id: string, reason: string) {
  must(await db().rpc("reject_application", { p_application_id: id, p_reason: reason }));
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------
export type ProjectStatus = "planned" | "active" | "on_hold" | "completed";
export const projectStatusLabel: Record<ProjectStatus, string> = {
  planned: "Planned", active: "Active", on_hold: "On hold", completed: "Completed",
};

export interface Project {
  id: string;
  name: string;
  site_province: string | null;
  site_city: string | null;
  site_address: string | null;
  start_date: string | null;
  end_date: string | null;
  status: ProjectStatus;
  notes: string | null;
  archived_at: string | null;
  archived_reason: string | null;
  /** The Project owner account, if one is set. */
  owner_id: string | null;
  updated_at: string;
}

export interface Staffing {
  requirement_id: string;
  project_id: string;
  skill_id: string;
  skill_label: string;
  headcount: number;
  proposed: number;
  confirmed: number;
  deployed: number;
  completed: number;
  gap: number;
}

export async function listProjects(showArchived: boolean) {
  let q = db().from("projects").select("*");
  q = showArchived ? q.not("archived_at", "is", null) : q.is("archived_at", null);
  const projects = must(await q.order("start_date", { ascending: true, nullsFirst: false }).order("name").limit(200)) as Project[];
  const ids = projects.map((p) => p.id);
  const staffing = ids.length
    ? must(await db().from("project_staffing").select("*").in("project_id", ids).order("skill_label")) as Staffing[]
    : [];
  return projects.map((p) => ({ ...p, staffing: staffing.filter((s) => s.project_id === p.id) }));
}

export async function getProject(id: string) {
  const [p, staffing, assignments, events] = await Promise.all([
    db().from("projects").select("*").eq("id", id).maybeSingle(),
    db().from("project_staffing").select("*").eq("project_id", id).order("skill_label"),
    db().from("assignment_list").select("*").eq("project_id", id).order("updated_at", { ascending: false }),
    db().from("events").select("id, occurred_at, actor_name, action, summary, details")
      .or(`and(entity_type.eq.project,entity_id.eq.${id}),details->>project_id.eq.${id}`)
      .order("occurred_at", { ascending: false }).limit(30),
  ]);
  return {
    project: must(p) as Project | null,
    staffing: must(staffing) as Staffing[],
    assignments: must(assignments) as AssignmentRow[],
    events: must(events) as EventLite[],
  };
}

export interface ProjectDraft {
  name: string; site_province: string; site_city: string; site_address: string;
  start_date: string; end_date: string; status: ProjectStatus; notes: string;
}

export const emptyProject = (): ProjectDraft => ({
  name: "", site_province: "", site_city: "", site_address: "", start_date: "", end_date: "", status: "planned", notes: "",
});

function projectRow(d: ProjectDraft) {
  return {
    name: d.name.trim(), site_province: nul(d.site_province), site_city: nul(d.site_city), site_address: nul(d.site_address),
    start_date: d.start_date || null, end_date: d.end_date || null, status: d.status, notes: nul(d.notes),
  };
}

export async function saveProject(d: ProjectDraft, id?: string) {
  if (id) {
    must(await db().from("projects").update(projectRow(d)).eq("id", id));
    return id;
  }
  return (must(await db().from("projects").insert(projectRow(d)).select("id").single()) as { id: string }).id;
}

export async function setRequirement(projectId: string, skillId: string, headcount: number, existingId?: string) {
  if (existingId) must(await db().from("project_requirements").update({ headcount }).eq("id", existingId));
  else must(await db().from("project_requirements").insert({ project_id: projectId, skill_id: skillId, headcount }));
}

export async function removeRequirement(id: string) {
  must(await db().from("project_requirements").delete().eq("id", id));
}

// ---------------------------------------------------------------------------
// Project team: one owner and any number of Deployers (Admin-managed)
// ---------------------------------------------------------------------------
export interface TeamMember {
  user_id: string;
  display_name: string;
  part: "owner" | "deployer";
}

export async function getProjectTeam(projectId: string) {
  return must(await db().rpc("project_team", { p_project_id: projectId })) as TeamMember[];
}

/** Active accounts that can be given a project (Admin only: profiles are private to Admins). */
export async function listTeamCandidates() {
  const res = await db().from("profiles").select("id, display_name, email, role")
    .in("role", ["owner", "deployer"]).eq("active", true).order("display_name");
  return must(res) as { id: string; display_name: string; email: string; role: "owner" | "deployer" }[];
}

export async function setProjectOwner(projectId: string, ownerId: string | null) {
  must(await db().from("projects").update({ owner_id: ownerId }).eq("id", projectId));
}

export async function addProjectDeployer(projectId: string, userId: string) {
  const res = await db().from("project_deployers").insert({ project_id: projectId, user_id: userId });
  if (res.error && (res.error as { code?: string }).code !== "23505") throw res.error;
}

export async function removeProjectDeployer(projectId: string, userId: string) {
  must(await db().from("project_deployers").delete().eq("project_id", projectId).eq("user_id", userId));
}

export async function archiveProject(id: string, reason: string) {
  must(await db().rpc("archive_project", { p_project_id: id, p_reason: reason }));
}

export async function restoreProject(id: string) {
  must(await db().rpc("restore_project", { p_project_id: id }));
}

// ---------------------------------------------------------------------------
// Assignments
// ---------------------------------------------------------------------------
export type AssignmentStatus = "proposed" | "confirmed" | "deployed" | "completed" | "cancelled";
export const assignmentStatusLabel: Record<AssignmentStatus, string> = {
  proposed: "Proposed", confirmed: "Confirmed", deployed: "Deployed", completed: "Completed", cancelled: "Cancelled",
};
export const ACTIVE: AssignmentStatus[] = ["proposed", "confirmed", "deployed"];

export interface AssignmentRow {
  id: string;
  worker_id: string;
  worker_name: string;
  worker_phone: string | null;
  project_id: string;
  project_name: string;
  site_city: string | null;
  site_province: string | null;
  skill_id: string;
  skill_label: string;
  start_date: string;
  end_date: string | null;
  status: AssignmentStatus;
  proposed_at: string;
  confirmed_at: string | null;
  deployed_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  dismissed: boolean;
  updated_at: string;
  /** Would they hire this worker again (0018); null until someone says. */
  rehire: "yes" | "no" | null;
  rehire_note: string | null;
  reviewed_at: string | null;
  /** Shown to Admins; others can't read other people's profiles. */
  reviewed_by_name: string | null;
}

/** A job that has ended and can carry a rehire note. */
export const canReview = (a: Pick<AssignmentRow, "status" | "dismissed">) =>
  a.status === "completed" || (a.status === "cancelled" && a.dismissed);

/** Set (yes/no, optional note) or clear (null) whether they'd hire the worker again. */
export async function reviewAssignment(id: string, rehire: "yes" | "no" | null, note?: string) {
  must(await db().rpc("review_assignment", { p_assignment_id: id, p_rehire: rehire, p_note: note?.trim() || null }));
}

export interface WorkerRehire {
  worker_id: string;
  latest: "yes" | "no";
  latest_note: string | null;
  latest_project: string;
  latest_at: string;
  yes_count: number;
  no_count: number;
}

/** Rehire records for these workers (Find workers, shortlists). */
export async function rehireFor(workerIds: string[]): Promise<Map<string, WorkerRehire>> {
  if (workerIds.length === 0) return new Map();
  const rows = must(await db().from("worker_rehire").select("*").in("worker_id", workerIds.slice(0, 200))) as WorkerRehire[];
  return new Map(rows.map((r) => [r.worker_id, r]));
}

export async function listAssignments(f: { status: AssignmentStatus | "active" | "all"; project: string; page: number }, pageSize = 25) {
  let q = db().from("assignment_list").select("*", { count: "exact" });
  if (f.status === "active") q = q.in("status", ACTIVE);
  else if (f.status !== "all") q = q.eq("status", f.status);
  if (f.project) q = q.eq("project_id", f.project);
  const from = f.page * pageSize;
  const { data, count, error } = await q.order("updated_at", { ascending: false }).range(from, from + pageSize - 1);
  if (error) throw error;
  return { rows: (data ?? []) as AssignmentRow[], total: count ?? 0 };
}

export async function workerAssignments(workerId: string) {
  const [a, contacts] = await Promise.all([
    db().from("assignment_list").select("*").eq("worker_id", workerId).order("proposed_at", { ascending: false }).limit(50),
    db().from("contact_attempts").select("id, outcome, notes, contacted_at, project_id").eq("worker_id", workerId)
      .order("contacted_at", { ascending: false }).limit(20),
  ]);
  return { assignments: must(a) as AssignmentRow[], contacts: must(contacts) as ContactAttempt[] };
}

export async function createAssignment(workerId: string, projectId: string, skillId: string, start: string, end?: string) {
  return must(await db().rpc("create_assignment", {
    p_worker_id: workerId, p_project_id: projectId, p_skill_id: skillId, p_start_date: start, p_end_date: end || null,
  })) as string;
}

export async function transitionAssignment(id: string, to: AssignmentStatus, reason?: string, dismiss = false) {
  must(await db().rpc("transition_assignment", { p_assignment_id: id, p_to: to, p_reason: reason ?? null, p_dismiss: dismiss }));
}

/** Valid next actions per status (mirrors the database rules). */
export const nextActions: Record<AssignmentStatus, { to: AssignmentStatus; label: string; dismiss?: boolean; destructive?: boolean }[]> = {
  proposed: [{ to: "confirmed", label: "Mark confirmed" }, { to: "cancelled", label: "Cancel proposal", destructive: true }],
  confirmed: [{ to: "deployed", label: "Mark deployed" }, { to: "cancelled", label: "Cancel assignment", destructive: true }],
  deployed: [
    { to: "completed", label: "Mark completed" },
    { to: "cancelled", label: "Dismiss worker", dismiss: true, destructive: true },
    { to: "cancelled", label: "Cancel assignment", destructive: true },
  ],
  completed: [],
  cancelled: [],
};

// ---------------------------------------------------------------------------
// Shortlists and contacts
// ---------------------------------------------------------------------------
export type ContactOutcome = "not_contacted" | "no_response" | "interested" | "declined" | "availability_confirmed";
export const contactOutcomeLabel: Record<ContactOutcome, string> = {
  not_contacted: "Not contacted", no_response: "No response", interested: "Interested",
  declined: "Declined", availability_confirmed: "Confirmed available",
};

export interface ContactAttempt {
  id: string;
  outcome: ContactOutcome;
  notes: string | null;
  contacted_at: string;
  project_id: string | null;
  worker_id?: string;
}

export interface Shortlist {
  id: string;
  name: string;
  project_id: string | null;
  skill_ids: string[];
  site_province: string | null;
  site_city: string | null;
  start_date: string | null;
  headcount: number | null;
  created_at: string;
}

export async function createShortlist(s: Omit<Shortlist, "id" | "created_at">) {
  return must(await db().from("shortlists").insert(s).select("*").single()) as Shortlist;
}

export async function listShortlists(projectId?: string) {
  let q = db().from("shortlists").select("*");
  if (projectId) q = q.eq("project_id", projectId);
  return must(await q.order("created_at", { ascending: false }).limit(100)) as Shortlist[];
}

export async function getShortlist(id: string) {
  const [s, items, contacts] = await Promise.all([
    db().from("shortlists").select("*").eq("id", id).maybeSingle(),
    db().from("shortlist_items").select("id, worker_id, added_at").eq("shortlist_id", id).order("added_at"),
    db().from("contact_attempts").select("id, worker_id, outcome, notes, contacted_at, project_id").eq("shortlist_id", id)
      .order("contacted_at", { ascending: false }),
  ]);
  const itemRows = must(items) as { id: string; worker_id: string; added_at: string }[];
  const workerIds = itemRows.map((i) => i.worker_id);
  const workers = workerIds.length
    ? must(await db().from("worker_directory").select("id, full_name, phone, email, city, province, skills, availability, availability_confirmed_at, available_from, archived_at, needs_confirmation, active_assignment").in("id", workerIds))
    : [];
  return {
    shortlist: must(s) as Shortlist | null,
    items: itemRows,
    workers: workers as ShortlistWorker[],
    contacts: must(contacts) as ContactAttempt[],
  };
}

export interface ShortlistWorker {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  city: string | null;
  province: string | null;
  skills: SkillRef[];
  availability: "available" | "unavailable" | "inactive";
  availability_confirmed_at: string | null;
  available_from: string | null;
  archived_at: string | null;
  needs_confirmation: boolean;
  active_assignment: { id: string; status: AssignmentStatus; project_name: string } | null;
}

export async function addToShortlist(shortlistId: string, workerId: string) {
  const res = await db().from("shortlist_items").insert({ shortlist_id: shortlistId, worker_id: workerId });
  if (res.error && (res.error as { code?: string }).code !== "23505") throw res.error;
}

export async function removeFromShortlist(itemId: string) {
  must(await db().from("shortlist_items").delete().eq("id", itemId));
}

export async function recordContact(c: { worker_id: string; shortlist_id?: string | null; project_id?: string | null; outcome: ContactOutcome; notes: string }) {
  must(await db().from("contact_attempts").insert({ ...c, notes: c.notes.trim() || null }));
}

export interface EventLite {
  id: number;
  occurred_at: string;
  actor_name: string | null;
  action: string;
  summary: string;
  details: Record<string, unknown>;
}
