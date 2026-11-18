import { beforeAll, describe, expect, it } from "vitest";
import { anonClient, backdateConfirmation, createUser, expectDenied, saveWorker, service, sql, uniq, type TestUser } from "./helpers";

let admin: TestUser;
let admin2: TestUser;
let contributor: TestUser;
let viewer: TestUser;
const today = new Date().toISOString().slice(0, 10);

beforeAll(async () => {
  [admin, admin2, contributor, viewer] = await Promise.all([
    createUser("admin", { name: "Nina Admin" }), createUser("admin"), createUser("contributor"), createUser("viewer"),
  ]);
});

async function freshSkill() {
  const { data, error } = await admin.client.from("skills").insert({ label: uniq("Rope access") }).select("id").single();
  if (error) throw error;
  return data.id as string;
}

describe("notifications", () => {
  it("assignment changes notify everyone active except the actor; read state is per user", async () => {
    const skill = await freshSkill();
    const { data: w } = await saveWorker(admin.client, { full_name: uniq("Notify Worker") }, [skill]);
    const { data: p } = await admin.client.from("projects").insert({ name: uniq("Notify Site"), status: "active" }).select("id").single();
    const { data: a, error } = await admin.client.rpc("create_assignment", { p_worker_id: w, p_project_id: p!.id, p_skill_id: skill, p_start_date: today, p_end_date: null });
    expect(error).toBeNull();

    const find = async (u: TestUser) => (await u.client.from("my_notifications").select("*").eq("entity_id", a)).data!;
    expect(await find(contributor)).toHaveLength(1);
    expect(await find(viewer)).toHaveLength(1);
    expect(await find(admin2)).toHaveLength(1);
    expect(await find(admin)).toHaveLength(0); // actor isn't notified of their own action
    expect((await find(viewer))[0]).toMatchObject({ action: "assignment.proposed", actor_name: "Nina Admin", read_at: null });

    // Mark read is per user and can't touch anyone else's.
    const viewerNote = (await find(viewer))[0];
    const contributorNote = (await find(contributor))[0];
    const other = await viewer.client.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", contributorNote.id).select();
    expect(other.data).toEqual([]);
    expect((await viewer.client.rpc("mark_notifications_read", { p_ids: [viewerNote.id, contributorNote.id] })).data).toBe(1);
    expect((await find(contributor))[0].read_at).toBeNull();
    expect((await find(viewer))[0].read_at).not.toBeNull();
  });

  it("Admin-only items reach Admins, not Contributors or Viewers", async () => {
    const { data: app } = await admin.client.from("applications").insert({ full_name: uniq("Notify Applicant") }).select("id").single();
    expect((await admin2.client.from("my_notifications").select("id").eq("entity_id", app!.id)).data).toHaveLength(1);
    expect((await contributor.client.from("my_notifications").select("id").eq("entity_id", app!.id)).data).toHaveLength(0);
    expect((await viewer.client.from("my_notifications").select("id").eq("entity_id", app!.id)).data).toHaveLength(0);
  });

  it("users can't create notifications or read anyone else's", async () => {
    const { data: ev } = await service.from("events").select("id").limit(1).single();
    expectDenied(await viewer.client.from("notifications").insert({ event_id: ev!.id, recipient_id: viewer.id }));
    const { data } = await viewer.client.from("notifications").select("recipient_id");
    expect(data!.every((n) => n.recipient_id === viewer.id)).toBe(true);
    expect((await anonClient().from("my_notifications").select("id")).data ?? []).toEqual([]);
  });
});

describe("access management", () => {
  it("only Admins change roles or access, never their own", async () => {
    const target = await createUser("viewer");
    expectDenied(await contributor.client.rpc("set_user_role", { p_user_id: target.id, p_role: "contributor" }));
    expectDenied(await viewer.client.rpc("set_user_active", { p_user_id: target.id, p_active: false }));
    expectDenied(await admin.client.rpc("set_user_role", { p_user_id: admin.id, p_role: "viewer" }));
    expectDenied(await admin.client.rpc("set_user_active", { p_user_id: admin.id, p_active: false }));
    expect((await admin.client.rpc("set_user_role", { p_user_id: target.id, p_role: "contributor" })).error).toBeNull();
    const { data } = await service.from("profiles").select("role").eq("id", target.id).single();
    expect(data!.role).toBe("contributor");
    // The affected user is told.
    expect((await target.client.from("my_notifications").select("action").eq("entity_id", target.id)).data)
      .toEqual([{ action: "user.role_changed" }]);
  });

  it("account events are Admin-only, except a person's own", async () => {
    const target = await createUser("viewer");
    expect((await admin.client.rpc("set_user_role", { p_user_id: target.id, p_role: "contributor" })).error).toBeNull();
    const accountEvents = async (u: TestUser) =>
      (await u.client.from("events").select("action").eq("entity_type", "user").eq("entity_id", target.id)).data!.map((e) => e.action).sort();
    expect(await accountEvents(admin2)).toEqual(["user.access_requested", "user.role_changed"]);
    expect(await accountEvents(viewer)).toEqual([]);
    expect(await accountEvents(contributor)).toEqual([]);
    expect(await accountEvents(target)).toEqual(["user.access_requested", "user.role_changed"]);
    // Non-account events stay visible to everyone with access.
    expect((await viewer.client.from("events").select("id").neq("entity_type", "user").limit(1)).data).toHaveLength(1);
  });

  it("suspending through the app ends access even with a live session", async () => {
    const target = await createUser("contributor");
    expect((await target.client.from("workers").select("id").limit(1)).data).toHaveLength(1);
    expect((await admin.client.rpc("set_user_active", { p_user_id: target.id, p_active: false })).error).toBeNull();
    expect((await target.client.from("workers").select("id").limit(1)).data).toEqual([]);
    expectDenied(await saveWorker(target.client, { full_name: "Blocked" }, [await freshSkill()]));
  });

  it("the last active Admin is protected, even against two Admins acting at once", async () => {
    // Narrow the database to exactly two active Admins for this test, then restore.
    // In SQL: earlier runs leave hundreds of Admins, too many ids for one API request.
    const others = await sql<{ id: string }>(
      "update public.profiles set active = false where role = 'admin' and active and id <> all($1::uuid[]) returning id",
      [[admin.id, admin2.id]]);
    const otherIds = others.map((o) => o.id);
    try {
      const [r1, r2] = await Promise.all([
        admin.client.rpc("set_user_active", { p_user_id: admin2.id, p_active: false }),
        admin2.client.rpc("set_user_role", { p_user_id: admin.id, p_role: "viewer" }),
      ]);
      expect([r1.error, r2.error].filter((e) => e === null)).toHaveLength(1);
      expect([r1, r2].find((r) => r.error)!.error!.message).toMatch(/last active Admin/);
      const { count } = await service.from("profiles").select("id", { count: "exact", head: true }).eq("role", "admin").eq("active", true);
      expect(count).toBe(1);
    } finally {
      await service.from("profiles").update({ role: "admin", active: true }).in("id", [admin.id, admin2.id]);
      if (otherIds.length) await sql("update public.profiles set active = true where id = any($1::uuid[])", [otherIds]);
    }
  });
});

describe("reports and export", () => {
  it("report numbers reconcile with fixture records", async () => {
    const skill = await freshSkill();
    const { data: w1 } = await saveWorker(admin.client, { full_name: uniq("Report A"), phone: "0917 123 0000" }, [skill]);
    await saveWorker(admin.client, { full_name: uniq("Report B") }, [skill]);
    await backdateConfirmation(w1 as string, new Date().toISOString());
    const { data: label } = await service.from("skills").select("label").eq("id", skill).single();

    const { data: p } = await admin.client.from("projects").insert({ name: uniq("Report Site"), status: "active" }).select("id, name").single();
    await admin.client.from("project_requirements").insert({ project_id: p!.id, skill_id: skill, headcount: 3 });
    await admin.client.rpc("create_assignment", { p_worker_id: w1, p_project_id: p!.id, p_skill_id: skill, p_start_date: today, p_end_date: null });

    const { data: r, error } = await viewer.client.rpc("report_summary");
    expect(error).toBeNull();
    const row = r.skills.find((s: { label: string }) => s.label === label!.label);
    // A is confirmed but now reserved; B was never confirmed.
    expect(row).toEqual({ label: label!.label, workers: 2, available_confirmed: 0, needs_confirmation: 1 });
    const site = r.staffing.find((s: { id: string }) => s.id === p!.id);
    expect(site).toMatchObject({ headcount: 3, proposed: 1, confirmed: 0, deployed: 0, gap: 2 });
    expect(JSON.stringify(r)).not.toMatch(/score|percent|forecast/i);
  });

  it("reports need an active account", async () => {
    expectDenied(await anonClient().rpc("report_summary"));
  });

  it("only Admins export, and each export is logged", async () => {
    expectDenied(await contributor.client.rpc("export_workers", { p_include_archived: false }));
    expectDenied(await viewer.client.rpc("export_workers", { p_include_archived: false }));
    const { data, error } = await admin.client.rpc("export_workers", { p_include_archived: false });
    expect(error).toBeNull();
    expect(data.length).toBeGreaterThan(0);
    expect(Object.keys(data[0])).toContain("needs_confirmation");
    const { data: ev } = await service.from("events").select("actor_id").eq("action", "workers.exported")
      .order("occurred_at", { ascending: false }).limit(1).single();
    expect(ev!.actor_id).toBe(admin.id);
  });
});
