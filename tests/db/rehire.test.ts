/** Rehire notes on ended assignments (migration 0018), checked with each person's own session. */
import { beforeAll, describe, expect, it } from "vitest";
import { backdateConfirmation, createUser, expectDenied, saveWorker, service, skillId, uniq, type TestUser } from "./helpers";

let admin: TestUser;
let deployer: TestUser;
let otherDeployer: TestUser;
let viewer: TestUser;
let scaffolder: string;
const today = new Date().toISOString().slice(0, 10);

beforeAll(async () => {
  [admin, deployer, otherDeployer, viewer] = await Promise.all([
    createUser("admin", { name: "Ana Admin" }), createUser("deployer"), createUser("deployer"), createUser("viewer"),
  ]);
  scaffolder = await skillId("Scaffolder");
});

async function newWorker() {
  const { data, error } = await saveWorker(admin.client,
    { full_name: uniq("Rehire Worker"), phone: "0917 000 3333", province: "Tarlac", city: "Capas" }, [scaffolder], {});
  if (error) throw error;
  await backdateConfirmation(data as string, new Date().toISOString());
  return data as string;
}

async function project(name = "Rehire Project") {
  const { data, error } = await admin.client.from("projects")
    .insert({ name: uniq(name), site_province: "Tarlac", site_city: "Capas", start_date: today, status: "active" }).select("id, name").single();
  if (error) throw error;
  const add = await admin.client.from("project_deployers").insert({ project_id: data.id, user_id: deployer.id });
  if (add.error) throw add.error;
  return data as { id: string; name: string };
}

/** An assignment taken through to `end` by the Deployer. */
async function ended(worker: string, projectId: string, end: "completed" | "dismissed" | "cancelled" | "deployed") {
  const { data: id, error } = await deployer.client.rpc("create_assignment", {
    p_worker_id: worker, p_project_id: projectId, p_skill_id: scaffolder, p_start_date: today, p_end_date: null,
  });
  if (error) throw error;
  const step = (to: string, reason?: string, dismiss = false) =>
    deployer.client.rpc("transition_assignment", { p_assignment_id: id, p_to: to, p_reason: reason ?? null, p_dismiss: dismiss });
  for (const to of ["confirmed", "deployed"]) { const r = await step(to); if (r.error) throw r.error; }
  if (end === "completed") await step("completed");
  if (end === "dismissed") await step("cancelled", "Left the site twice", true);
  if (end === "cancelled") await step("cancelled", "Project paused");
  return id as string;
}

const review = (u: TestUser, id: string, rehire: string | null, note?: string) =>
  u.client.rpc("review_assignment", { p_assignment_id: id, p_rehire: rehire, p_note: note ?? null });

describe("rehire notes", () => {
  it("the project's Deployer records yes/no with a note on a completed job; it shows in the history and Find workers", async () => {
    const worker = await newWorker();
    const p1 = await project("First Site");
    const a1 = await ended(worker, p1.id, "completed");
    expect((await review(deployer, a1, "yes", "  Careful work, good with the team  ")).error).toBeNull();

    const { data: row } = await viewer.client.from("assignment_list").select("rehire, rehire_note, reviewed_at").eq("id", a1).single();
    expect(row).toMatchObject({ rehire: "yes", rehire_note: "Careful work, good with the team" });
    expect(row!.reviewed_at).not.toBeNull();

    // A later job ends badly: dismissed, would not rehire. The latest one leads.
    const p2 = await project("Second Site");
    const a2 = await ended(worker, p2.id, "dismissed");
    expect((await review(admin, a2, "no", "Left the site twice")).error).toBeNull();
    const { data: summary } = await viewer.client.from("worker_rehire").select("*").eq("worker_id", worker).single();
    expect(summary).toMatchObject({ latest: "no", latest_note: "Left the site twice", latest_project: p2.name, yes_count: 1, no_count: 1 });

    const { data: ev } = await service.from("events").select("summary, actor_id").eq("action", "assignment.reviewed").eq("entity_id", a2);
    expect(ev).toEqual([{ summary: expect.stringMatching(/^Would not rehire Rehire Worker/), actor_id: admin.id }]);

    // Clearing removes it.
    expect((await review(deployer, a1, null)).error).toBeNull();
    const { data: after } = await viewer.client.from("worker_rehire").select("yes_count, no_count").eq("worker_id", worker).single();
    expect(after).toEqual({ yes_count: 0, no_count: 1 });
  });

  it("only an Admin or that project's Deployer, and only once the job has ended", async () => {
    const worker = await newWorker();
    const p = await project();
    const done = await ended(worker, p.id, "completed");
    expectDenied(await review(otherDeployer, done, "no"));
    expectDenied(await review(viewer, done, "no"));

    const w2 = await newWorker();
    const running = await ended(w2, p.id, "deployed");
    expect((await review(deployer, running, "yes")).error?.message).toMatch(/once the job is completed/);
    const w3 = await newWorker();
    const cancelled = await ended(w3, p.id, "cancelled");
    expect((await review(deployer, cancelled, "yes")).error?.message).toMatch(/once the job is completed/);

    expect((await review(deployer, done, "maybe")).error?.message).toMatch(/yes or no/);
    expect((await review(deployer, done, "yes", "x".repeat(501))).error?.message).toMatch(/500 characters/);
    // Direct writes stay blocked: only the workflow function changes assignments.
    expectDenied(await deployer.client.from("assignments").update({ rehire: "yes" }).eq("id", done).select());
  });
});
