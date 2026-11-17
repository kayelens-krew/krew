/**
 * Project owners and Deployers (migrations 0012–0013). Every permission is checked with
 * the person's own signed-in session; the service client only sets up fixtures.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { backdateConfirmation, createUser, expectDenied, saveWorker, service, skillId, uniq, type TestUser } from "./helpers";

let admin: TestUser;
let owner: TestUser;
let otherOwner: TestUser;
let deployer: TestUser;
let otherDeployer: TestUser;
let viewer: TestUser;
let scaffolder: string;
let mason: string;
const today = new Date().toISOString().slice(0, 10);

async function newWorker(skills = [scaffolder]) {
  const { data, error } = await saveWorker(admin.client,
    { full_name: uniq("Team Worker"), phone: "0917 000 2222", province: "Tarlac", city: "Capas" }, skills, {});
  if (error) throw error;
  await backdateConfirmation(data as string, new Date().toISOString());
  return data as string;
}

/** A project owned by `owner` with `deployer` on its team. */
async function teamProject() {
  const { data, error } = await admin.client.from("projects")
    .insert({ name: uniq("Team Project"), site_province: "Tarlac", site_city: "Capas", start_date: today, status: "active", owner_id: owner.id })
    .select("id").single();
  if (error) throw error;
  const add = await admin.client.from("project_deployers").insert({ project_id: data.id, user_id: deployer.id });
  if (add.error) throw add.error;
  return data.id as string;
}

const propose = (u: TestUser, worker: string, project: string) =>
  u.client.rpc("create_assignment", { p_worker_id: worker, p_project_id: project, p_skill_id: scaffolder, p_start_date: today, p_end_date: null });

beforeAll(async () => {
  [admin, owner, otherOwner, deployer, otherDeployer, viewer] = await Promise.all([
    createUser("admin"), createUser("owner", { name: "Olive Owner" }), createUser("owner"),
    createUser("deployer", { name: "Dan Deployer" }), createUser("deployer"), createUser("viewer"),
  ]);
  scaffolder = await skillId("Scaffolder");
  mason = await skillId("Mason");
});

describe("project team setup", () => {
  it("only an Admin sets the owner and Deployers, and only to accounts with those roles", async () => {
    const project = await teamProject();
    for (const u of [owner, deployer, viewer]) {
      const upd = await u.client.from("projects").update({ owner_id: u.id }).eq("id", project).select();
      expect(upd.error !== null || upd.data!.length === 0).toBe(true);
      expectDenied(await u.client.from("project_deployers").insert({ project_id: project, user_id: otherDeployer.id }));
    }
    expectDenied(await admin.client.from("projects").update({ owner_id: viewer.id }).eq("id", project));
    expectDenied(await admin.client.from("project_deployers").insert({ project_id: project, user_id: owner.id }));
  });

  it("everyone can read the team's names through project_team", async () => {
    const project = await teamProject();
    const { data, error } = await viewer.client.rpc("project_team", { p_project_id: project });
    expect(error).toBeNull();
    expect(data).toEqual(expect.arrayContaining([
      expect.objectContaining({ user_id: owner.id, display_name: "Olive Owner", part: "owner" }),
      expect.objectContaining({ user_id: deployer.id, display_name: "Dan Deployer", part: "deployer" }),
    ]));
  });

  it("the new owner and Deployer are notified", async () => {
    const project = await teamProject();
    for (const u of [owner, deployer]) {
      const { data } = await u.client.from("my_notifications").select("action").eq("entity_id", project);
      expect(data!.map((n) => n.action)).toEqual(expect.arrayContaining([
        u === owner ? "project.owner_changed" : "project.deployer_added",
      ]));
    }
  });
});

describe("Project owner", () => {
  it("adds, changes and removes staffing needs on their own project only", async () => {
    const project = await teamProject();
    const ins = await owner.client.from("project_requirements").insert({ project_id: project, skill_id: mason, headcount: 3 }).select("id").single();
    expect(ins.error).toBeNull();
    const upd = await owner.client.from("project_requirements").update({ headcount: 5 }).eq("id", ins.data!.id).select();
    expect(upd.data).toHaveLength(1);
    for (const u of [otherOwner, deployer, viewer]) {
      expectDenied(await u.client.from("project_requirements").insert({ project_id: project, skill_id: scaffolder, headcount: 1 }));
      const other = await u.client.from("project_requirements").update({ headcount: 9 }).eq("id", ins.data!.id).select();
      expect(other.error !== null || other.data!.length === 0).toBe(true);
    }
    const del = await owner.client.from("project_requirements").delete().eq("id", ins.data!.id).select();
    expect(del.data).toHaveLength(1);
  });

  it("can't edit the project itself, assign workers or shortlist", async () => {
    const project = await teamProject();
    const worker = await newWorker();
    const upd = await owner.client.from("projects").update({ name: "Renamed" }).eq("id", project).select();
    expect(upd.error !== null || upd.data!.length === 0).toBe(true);
    expectDenied(await propose(owner, worker, project));
    expectDenied(await owner.client.from("shortlists").insert({ name: "X", project_id: project }));
    expectDenied(await owner.client.rpc("archive_project", { p_project_id: project, p_reason: "nope nope" }));
  });

  it("a request notifies that project's Deployers and Admins, not other Deployers", async () => {
    const project = await teamProject();
    const { error } = await owner.client.from("project_requirements").insert({ project_id: project, skill_id: mason, headcount: 2 });
    expect(error).toBeNull();
    const notes = async (u: TestUser) => (await u.client.from("my_notifications").select("action, summary")
      .eq("entity_id", project).eq("action", "staffing.requested")).data!;
    expect(await notes(deployer)).toHaveLength(1);
    expect((await notes(deployer))[0].summary).toContain("needs 2 × Mason");
    expect(await notes(admin)).toHaveLength(1);
    expect(await notes(otherDeployer)).toHaveLength(0);
    expect(await notes(owner)).toHaveLength(0); // the person who asked isn't told about their own request
  });

  it("loses the rights when their role changes", async () => {
    const project = await teamProject();
    const demoted = await createUser("owner");
    await admin.client.from("projects").update({ owner_id: demoted.id }).eq("id", project);
    expect((await admin.client.rpc("set_user_role", { p_user_id: demoted.id, p_role: "viewer" })).error).toBeNull();
    expectDenied(await demoted.client.from("project_requirements").insert({ project_id: project, skill_id: mason, headcount: 1 }));
  });
});

describe("Deployer", () => {
  it("shortlists, records contact and runs the workflow on their project", async () => {
    const project = await teamProject();
    const worker = await newWorker();
    const list = await deployer.client.from("shortlists").insert({ name: uniq("List"), project_id: project, skill_ids: [scaffolder] }).select("id").single();
    expect(list.error).toBeNull();
    expect((await deployer.client.from("shortlist_items").insert({ shortlist_id: list.data!.id, worker_id: worker })).error).toBeNull();
    expect((await deployer.client.from("contact_attempts")
      .insert({ worker_id: worker, shortlist_id: list.data!.id, project_id: project, outcome: "interested" })).error).toBeNull();
    const { data: id, error } = await propose(deployer, worker, project);
    expect(error).toBeNull();
    for (const to of ["confirmed", "deployed", "completed"]) {
      expect((await deployer.client.rpc("transition_assignment", { p_assignment_id: id, p_to: to, p_reason: null, p_dismiss: false })).error).toBeNull();
    }
  });

  it("can't act on projects they aren't on, or without a project", async () => {
    const project = await teamProject();
    const worker = await newWorker();
    expectDenied(await propose(otherDeployer, worker, project));
    expectDenied(await otherDeployer.client.from("shortlists").insert({ name: "X", project_id: project }));
    expectDenied(await deployer.client.from("shortlists").insert({ name: "X" }));
    expectDenied(await deployer.client.from("contact_attempts").insert({ worker_id: worker, outcome: "interested" }));
    const { data: id } = await propose(admin, worker, project);
    expectDenied(await otherDeployer.client.rpc("transition_assignment", { p_assignment_id: id, p_to: "confirmed", p_reason: null, p_dismiss: false }));
    const list = await admin.client.from("shortlists").insert({ name: uniq("Admin list"), project_id: project }).select("id").single();
    const other = await newWorker();
    expectDenied(await otherDeployer.client.from("shortlist_items").insert({ shortlist_id: list.data!.id, worker_id: other }));
  });

  it("can't change staffing needs, projects or another project's team", async () => {
    const project = await teamProject();
    expectDenied(await deployer.client.from("project_requirements").insert({ project_id: project, skill_id: mason, headcount: 1 }));
    const upd = await deployer.client.from("projects").update({ name: "Renamed" }).eq("id", project).select();
    expect(upd.error !== null || upd.data!.length === 0).toBe(true);
    const del = await deployer.client.from("project_deployers").delete().eq("project_id", project).select();
    expect(del.error !== null || del.data!.length === 0).toBe(true);
  });

  it("loses the project once an Admin removes them", async () => {
    const project = await teamProject();
    const worker = await newWorker();
    await admin.client.from("project_deployers").delete().eq("project_id", project).eq("user_id", deployer.id);
    expectDenied(await propose(deployer, worker, project));
  });
});

describe("Can also edit workers", () => {
  const tryWorker = (u: TestUser) =>
    saveWorker(u.client, { full_name: uniq("Contrib"), phone: "0917 000 3333", province: "Tarlac", city: "Capas" }, [mason]);

  it("lets an owner or Deployer edit workers only while it's on", async () => {
    const d = await createUser("deployer");
    expectDenied(await tryWorker(d));
    expect((await admin.client.rpc("set_user_can_contribute", { p_user_id: d.id, p_value: true })).error).toBeNull();
    expect((await tryWorker(d)).error).toBeNull();
    expect((await admin.client.rpc("set_user_can_contribute", { p_user_id: d.id, p_value: false })).error).toBeNull();
    expectDenied(await tryWorker(d));

    const o = await createUser("owner");
    await admin.client.rpc("set_user_can_contribute", { p_user_id: o.id, p_value: true });
    expect((await tryWorker(o)).error).toBeNull();
  });

  it("does nothing for a Viewer, and only an Admin can set it", async () => {
    const v = await createUser("viewer");
    await service.from("profiles").update({ can_contribute: true }).eq("id", v.id);
    expectDenied(await tryWorker(v));
    const d = await createUser("deployer");
    expectDenied(await d.client.rpc("set_user_can_contribute", { p_user_id: d.id, p_value: true }));
    expectDenied(await viewer.client.rpc("set_user_can_contribute", { p_user_id: d.id, p_value: true }));
    const self = await d.client.from("profiles").update({ can_contribute: true }).eq("id", d.id).select();
    expect(self.error !== null || self.data!.length === 0).toBe(true);
    expect((await service.from("profiles").select("can_contribute").eq("id", d.id).single()).data!.can_contribute).toBe(false);
  });
});
