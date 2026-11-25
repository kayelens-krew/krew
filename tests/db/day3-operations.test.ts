import { beforeAll, describe, expect, it } from "vitest";
import { backdateConfirmation, createUser, expectDenied, saveWorker, service, skillId, uniq, type TestUser } from "./helpers";

let admin: TestUser;
let admin2: TestUser;
let contributor: TestUser;
let viewer: TestUser;
let scaffolder: string;
let mason: string;
const today = new Date().toISOString().slice(0, 10);

async function newWorker(name = uniq("Ops Worker"), skills = [scaffolder]) {
  const { data, error } = await saveWorker(admin.client, { full_name: name, phone: "0917 000 1111", province: "Tarlac", city: "Capas" },
    skills, {});
  if (error) throw error;
  await backdateConfirmation(data as string, new Date().toISOString());
  return data as string;
}

async function newProject(name = uniq("Ops Project")) {
  const { data, error } = await admin.client.from("projects")
    .insert({ name, site_province: "Tarlac", site_city: "Capas", start_date: today, status: "active" }).select("id").single();
  if (error) throw error;
  return data.id as string;
}

async function newApplication(extra: Record<string, unknown> = {}) {
  const { data, error } = await admin.client.from("applications")
    .insert({ full_name: uniq("Applicant"), phone: "0917 222 0000", skill_ids: [mason], ...extra }).select("id").single();
  if (error) throw error;
  return data.id as string;
}

const deploy = (client: TestUser["client"], worker: string, project: string, skill = scaffolder) =>
  client.rpc("create_assignment", { p_worker_id: worker, p_project_id: project, p_skill_id: skill, p_start_date: today, p_end_date: null });
const move = (id: string, to: string, reason: string | null = null, dismiss = false, client = admin.client) =>
  client.rpc("transition_assignment", { p_assignment_id: id, p_to: to, p_reason: reason, p_dismiss: dismiss });

beforeAll(async () => {
  [admin, admin2, contributor, viewer] = await Promise.all([
    createUser("admin"), createUser("admin"), createUser("contributor"), createUser("viewer"),
  ]);
  scaffolder = await skillId("Scaffolder");
  mason = await skillId("Mason");
});

describe("role boundaries for operational writes", () => {
  it("Contributor and Viewer cannot write applications, projects, assignments, shortlists or contacts", async () => {
    const worker = await newWorker();
    const project = await newProject();
    const app = await newApplication();
    for (const u of [contributor, viewer]) {
      expectDenied(await u.client.from("applications").insert({ full_name: "X", skill_ids: [] }));
      const upd = await u.client.from("applications").update({ notes: "x" }).eq("id", app).select();
      expect(upd.error !== null || upd.data!.length === 0).toBe(true);
      expectDenied(await u.client.rpc("approve_application", { p_application_id: app, p_note: null }));
      expectDenied(await u.client.rpc("reject_application", { p_application_id: app, p_reason: "nope nope" }));
      expectDenied(await u.client.from("projects").insert({ name: "X" }));
      expectDenied(await u.client.from("project_requirements").insert({ project_id: project, skill_id: mason, headcount: 1 }));
      expectDenied(await deploy(u.client, worker, project));
      expectDenied(await u.client.from("shortlists").insert({ name: "X" }));
      expectDenied(await u.client.from("contact_attempts").insert({ worker_id: worker, outcome: "interested" }));
      expectDenied(await u.client.rpc("archive_project", { p_project_id: project, p_reason: "nope nope" }));
    }
  });

  it("even Admin cannot write assignments directly, only through workflow functions", async () => {
    const worker = await newWorker();
    const project = await newProject();
    expectDenied(await admin.client.from("assignments").insert({ worker_id: worker, project_id: project, skill_id: scaffolder, start_date: today }));
    const { data: id } = await deploy(admin.client, worker, project);
    expectDenied(await admin.client.from("assignments").update({ status: "deployed" }).eq("id", id));
    expectDenied(await admin.client.from("assignments").delete().eq("id", id));
  });
});

describe("applications", () => {
  it("approval creates exactly one linked worker, and a retry returns the same worker", async () => {
    const app = await newApplication({ city: "Capas", province: "Tarlac", notes: "Has own tools" });
    const first = await admin.client.rpc("approve_application", { p_application_id: app, p_note: "Good references" });
    expect(first.error).toBeNull();
    const again = await admin.client.rpc("approve_application", { p_application_id: app, p_note: null });
    expect(again.data).toEqual({ worker_id: first.data.worker_id, already_approved: true });
    const { data: workers } = await viewer.client.from("workers").select("id, availability_confirmed_at").eq("source_application_id", app);
    expect(workers).toHaveLength(1);
    expect(workers![0].availability_confirmed_at).toBeNull(); // must be confirmed by a person
  });

  it("five simultaneous approvals by two Admins still create exactly one worker", async () => {
    const app = await newApplication();
    const results = await Promise.all([admin, admin2, admin, admin2, admin].map((u) =>
      u.client.rpc("approve_application", { p_application_id: app, p_note: null })));
    expect(results.every((r) => r.error === null)).toBe(true);
    expect(new Set(results.map((r) => r.data.worker_id)).size).toBe(1);
    expect(results.filter((r) => !r.data.already_approved)).toHaveLength(1);
    const { count } = await service.from("workers").select("id", { count: "exact", head: true }).eq("source_application_id", app);
    expect(count).toBe(1);
  });

  it("rejection keeps the application, never creates a worker, and blocks later approval", async () => {
    const app = await newApplication();
    expectDenied(await admin.client.rpc("reject_application", { p_application_id: app, p_reason: "" }));
    expect((await admin.client.rpc("reject_application", { p_application_id: app, p_reason: "Not enough experience" })).error).toBeNull();
    expectDenied(await admin.client.rpc("approve_application", { p_application_id: app, p_note: null }));
    const { data } = await viewer.client.from("applications").select("status, decision_note, worker_id").eq("id", app).single();
    expect(data).toEqual({ status: "rejected", decision_note: "Not enough experience", worker_id: null });
  });

  it("decisions can't be made or rewritten by direct updates", async () => {
    const app = await newApplication();
    expectDenied(await admin.client.from("applications").update({ status: "approved" }).eq("id", app));
    expect((await admin.client.from("applications").update({ status: "under_review" }).eq("id", app)).error).toBeNull();
    await admin.client.rpc("approve_application", { p_application_id: app, p_note: null });
    expectDenied(await admin.client.from("applications").update({ full_name: "Rewritten" }).eq("id", app));
  });

  it("a failed approval rolls back completely", async () => {
    // Combined notes exceed the worker notes limit, so the worker insert fails mid-approval.
    const app = await newApplication({ notes: "n".repeat(3990), availability_note: "a".repeat(100) });
    expectDenied(await admin.client.rpc("approve_application", { p_application_id: app, p_note: null }));
    const { data } = await viewer.client.from("applications").select("status, worker_id").eq("id", app).single();
    expect(data).toEqual({ status: "new", worker_id: null });
    const { count } = await service.from("workers").select("id", { count: "exact", head: true }).eq("source_application_id", app);
    expect(count).toBe(0);
  });
});

describe("assignments and reservations", () => {
  it("simultaneous deploys of one worker by two Admins commit exactly one active assignment", async () => {
    const worker = await newWorker();
    const projects = await Promise.all([newProject(), newProject(), newProject(), newProject()]);
    const results = await Promise.all(projects.map((p, i) => deploy((i % 2 ? admin2 : admin).client, worker, p)));
    expect(results.filter((r) => r.error === null)).toHaveLength(1);
    for (const r of results.filter((x) => x.error)) expect(r.error!.message).toMatch(/assigned by someone else/);
    const { count } = await service.from("assignments").select("id", { count: "exact", head: true })
      .eq("worker_id", worker).in("status", ["proposed", "confirmed", "deployed"]);
    expect(count).toBe(1);
  });

  it("reserved workers drop out of matching and come back after completion", async () => {
    const name = uniq("Reserve Me");
    const worker = await newWorker(name);
    const project = await newProject();
    const matchNames = async () => {
      const { data } = await viewer.client.rpc("match_workers", { p_skill_ids: [scaffolder], p_start_date: today, p_province: "Tarlac", p_city: "Capas" });
      return { names: [...data.matches, ...data.needs_confirmation].map((m: { full_name: string }) => m.full_name), reserved: data.totals.reserved };
    };
    expect((await matchNames()).names).toContain(name);
    const { data: id } = await deploy(admin.client, worker, project);
    const during = await matchNames();
    expect(during.names).not.toContain(name);
    expect(during.reserved).toBeGreaterThanOrEqual(1);
    expect((await move(id, "completed")).error).toBeNull();
    expect((await matchNames()).names).toContain(name);
  });

  it("assigning deploys straight away, with no approval step", async () => {
    const worker = await newWorker();
    const project = await newProject();
    const { data: id, error } = await deploy(admin.client, worker, project);
    expect(error).toBeNull();
    const { data } = await viewer.client.from("assignments").select("status, confirmed_at, deployed_at").eq("id", id).single();
    expect(data!.status).toBe("deployed");
    expect(data!.deployed_at).not.toBeNull();
    const { data: events } = await viewer.client.from("events").select("action").eq("entity_id", id);
    expect(events!.map((e) => e.action)).toEqual(["assignment.deployed"]);
  });

  it("only legal transitions are allowed; cancel needs a reason; only deployed workers are dismissed", async () => {
    const worker = await newWorker();
    const project = await newProject();
    const { data: id } = await deploy(admin.client, worker, project);
    expectDenied(await move(id, "confirmed"));
    expectDenied(await move(id, "deployed"));
    expectDenied(await move(id, "cancelled", ""));
    expect((await move(id, "cancelled", "Left the site without notice", true)).error).toBeNull();
    expectDenied(await move(id, "completed"));
    const { data } = await viewer.client.from("assignments").select("status, dismissed, cancel_reason").eq("id", id).single();
    expect(data).toEqual({ status: "cancelled", dismissed: true, cancel_reason: "Left the site without notice" });
    // History stays, and the worker can be deployed again.
    expect((await deploy(admin.client, worker, project)).error).toBeNull();
  });

  it("completion keeps a worker's explicit Unavailable status", async () => {
    const worker = await newWorker();
    const project = await newProject();
    const { data: id } = await deploy(admin.client, worker, project);
    // A Contributor records that the worker needs time off after this job.
    expect((await contributor.client.rpc("confirm_worker_availability", { p_worker_id: worker, p_availability: "unavailable", p_available_from: null })).error).toBeNull();
    expect((await move(id, "completed")).error).toBeNull();
    const { data } = await viewer.client.from("workers").select("availability").eq("id", worker).single();
    expect(data!.availability).toBe("unavailable");
  });

  it("eligibility is checked: unavailable, inactive or wrong-skill workers can't be deployed", async () => {
    const worker = await newWorker();
    const project = await newProject();
    expectDenied(await deploy(admin.client, worker, project, mason));
    await contributor.client.rpc("confirm_worker_availability", { p_worker_id: worker, p_availability: "unavailable", p_available_from: null });
    expect(expectDenied(await deploy(admin.client, worker, project)).message).toMatch(/unavailable/);
    const other = await newWorker();
    await contributor.client.rpc("confirm_worker_availability", { p_worker_id: other, p_availability: "inactive", p_available_from: null });
    expectDenied(await deploy(admin.client, other, project));
  });

  it("archiving is blocked while active, and archive keeps assignment and event history", async () => {
    const worker = await newWorker();
    const project = await newProject();
    const { data: id } = await deploy(admin.client, worker, project);
    expectDenied(await admin.client.rpc("archive_project", { p_project_id: project, p_reason: "Contract ended" }));
    expectDenied(await admin.client.rpc("archive_worker", { p_worker_id: worker, p_reason: "Moved away" }));
    await move(id, "cancelled", "Client postponed");
    expect((await admin.client.rpc("archive_project", { p_project_id: project, p_reason: "Contract ended" })).error).toBeNull();
    expect((await viewer.client.from("assignments").select("id").eq("project_id", project)).data).toHaveLength(1);
    const { data: events } = await viewer.client.from("events").select("action").eq("entity_id", id);
    expect(events!.map((e) => e.action).sort()).toEqual(["assignment.cancelled", "assignment.deployed"]);
    // Archived projects take no new assignments.
    expectDenied(await deploy(admin.client, await newWorker(), project));
  });

  it("completed workers still fill the need; cancelled ones reopen it", async () => {
    const project = await newProject();
    await admin.client.from("project_requirements").insert({ project_id: project, skill_id: scaffolder, headcount: 3 });
    const [w1, w2, w3] = [await newWorker(), await newWorker(), await newWorker()];
    const { data: a1 } = await deploy(admin.client, w1, project);
    const { data: a2 } = await deploy(admin.client, w2, project);
    await deploy(admin.client, w3, project);
    await move(a1, "completed");
    await move(a2, "cancelled", "Left the site");
    const { data } = await viewer.client.from("project_staffing").select("headcount, proposed, confirmed, deployed, completed, gap").eq("project_id", project).single();
    expect(data).toEqual({ headcount: 3, proposed: 0, confirmed: 0, deployed: 1, completed: 1, gap: 1 });
  });

  it("filling a request marks its notifications read", async () => {
    const project = await newProject();
    await admin.client.from("project_requirements").insert({ project_id: project, skill_id: scaffolder, headcount: 2 });
    const unread = async () => {
      const { data } = await admin2.client.from("my_notifications").select("read_at, details").eq("action", "staffing.requested");
      return data!.filter((n) => n.details?.project_id === project && n.read_at === null).length;
    };
    expect(await unread()).toBe(1);
    await deploy(admin.client, await newWorker(), project);
    expect(await unread()).toBe(1); // one still missing
    await deploy(admin.client, await newWorker(), project);
    expect(await unread()).toBe(0);
  });
});

describe("shortlists and contact outcomes", () => {
  it("shortlisting doesn't reserve; contact outcomes are append-only and can confirm availability", async () => {
    const worker = await newWorker();
    await backdateConfirmation(worker, null);
    const { data: list, error } = await admin.client.from("shortlists")
      .insert({ name: uniq("Scaffolders"), skill_ids: [scaffolder], start_date: today, headcount: 2 }).select("id").single();
    expect(error).toBeNull();
    expect((await admin.client.from("shortlist_items").insert({ shortlist_id: list!.id, worker_id: worker })).error).toBeNull();
    const { count } = await service.from("assignments").select("id", { count: "exact", head: true }).eq("worker_id", worker);
    expect(count).toBe(0);

    const { data: attempt } = await admin.client.from("contact_attempts")
      .insert({ worker_id: worker, shortlist_id: list!.id, outcome: "availability_confirmed", notes: "Called, can start Monday" })
      .select("id, actor_id").single();
    expect(attempt!.actor_id).toBe(admin.id);
    const { data: w } = await viewer.client.from("worker_directory").select("needs_confirmation, availability_confirmed_by").eq("id", worker).single();
    expect(w).toEqual({ needs_confirmation: false, availability_confirmed_by: admin.id });
    const upd = await admin.client.from("contact_attempts").update({ notes: "edited" }).eq("id", attempt!.id).select();
    expect(upd.error !== null || upd.data!.length === 0).toBe(true);
    // Actor can't be spoofed.
    expectDenied(await admin.client.from("contact_attempts").insert({ worker_id: worker, outcome: "interested", actor_id: admin2.id }));
  });
});
