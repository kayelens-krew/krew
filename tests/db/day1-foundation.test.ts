import { beforeAll, describe, expect, it } from "vitest";
import {
  anonClient, createUser, expectDenied, saveWorker, service, setActive, skillId, uniq, type TestUser,
} from "./helpers";

let admin: TestUser;
let contributor: TestUser;
let viewer: TestUser;
let welder: string;
let mason: string;
let workerId: string;

beforeAll(async () => {
  [admin, contributor, viewer] = await Promise.all([
    createUser("admin", { name: "Ana Admin" }),
    createUser("contributor", { name: "Cora Contributor" }),
    createUser("viewer", { name: "Vic Viewer" }),
  ]);
  welder = await skillId("Welder");
  mason = await skillId("Mason");
  const { data, error } = await saveWorker(admin.client,
    { full_name: uniq("Seed Worker"), phone: "0917 555 0101", province: "Tarlac", city: "Capas" }, [welder]);
  if (error) throw error;
  workerId = data as string;
});

describe("anonymous and unapproved access", () => {
  it("anonymous users read nothing", async () => {
    const anon = anonClient();
    for (const table of ["workers", "profiles", "events", "skills", "worker_directory"]) {
      const { data, error } = await anon.from(table).select("*").limit(1);
      expect(error ?? data?.length === 0, `${table} readable by anon`).toBeTruthy();
      if (!error) expect(data).toEqual([]);
    }
  });

  it("an account that hasn't been activated reads no operational data", async () => {
    const pending = await createUser("viewer", { active: false });
    const { data } = await pending.client.from("workers").select("id");
    expect(data).toEqual([]);
    // It can still see its own profile, so the app can say access is pending.
    const { data: me } = await pending.client.rpc("my_access");
    expect(me).toEqual([{ role: "viewer", active: false }]);
  });

  it("a suspended user loses access even though their session is still valid", async () => {
    const user = await createUser("contributor");
    expect((await user.client.from("workers").select("id")).data!.length).toBeGreaterThan(0);
    await setActive(user.id, false);
    expect((await user.client.from("workers").select("id")).data).toEqual([]);
    expectDenied(await saveWorker(user.client, { full_name: uniq("Blocked") }, [welder]));
  });
});

describe("worker permissions", () => {
  it("Contributor adds and edits a worker, and it persists for a fresh session", async () => {
    const name = uniq("Juan Dela Cruz");
    const { data: id, error } = await saveWorker(contributor.client,
      { full_name: name, phone: "+63 918 222 3344", province: "Pampanga", city: "Angeles",
        experience_years: 5, willing_to_travel: true },
      [welder, mason], { primary: mason, areas: [{ province: "Tarlac" }] });
    expect(error).toBeNull();

    const { data: before } = await contributor.client.from("workers").select("updated_at").eq("id", id).single();
    const edit = await saveWorker(contributor.client, { full_name: name, city: "San Fernando", province: "Pampanga" },
      [welder], { id: id as string, expected: before!.updated_at });
    expect(edit.error).toBeNull();

    // "Reload": a brand-new signed-in session sees the saved data.
    const again = await createUser("viewer");
    const { data: row } = await again.client.from("worker_directory").select("*").eq("id", id).single();
    expect(row.city).toBe("San Fernando");
    expect(row.skills.map((s: { label: string }) => s.label)).toEqual(["Welder"]);
    expect(row.created_by).toBe(contributor.id);
  });

  it("Viewer cannot write workers by any route", async () => {
    expectDenied(await saveWorker(viewer.client, { full_name: uniq("Nope") }, [welder]));
    expectDenied(await viewer.client.from("workers").insert({ full_name: uniq("Nope") }));
    const upd = await viewer.client.from("workers").update({ notes: "x" }).eq("id", workerId).select();
    expect(upd.error !== null || upd.data!.length === 0).toBe(true);
    expectDenied(await viewer.client.from("worker_skills").insert({ worker_id: workerId, skill_id: mason }));
  });

  it("nobody can hard-delete a worker", async () => {
    const del = await admin.client.from("workers").delete().eq("id", workerId).select();
    expect(del.error).not.toBeNull();
  });

  it("Contributor cannot archive or touch system-owned fields", async () => {
    expectDenied(await contributor.client.rpc("archive_worker", { p_worker_id: workerId, p_reason: "Left company" }));
    expectDenied(await contributor.client.from("workers").update({ archived_at: new Date().toISOString() }).eq("id", workerId));
    expectDenied(await contributor.client.from("workers").update({ created_by: contributor.id }).eq("id", workerId));
    expectDenied(await contributor.client.from("workers").update({ source_application_id: crypto.randomUUID() }).eq("id", workerId));
  });

  it("Admin archives with a reason; archived workers are frozen for Contributors", async () => {
    const { data: id } = await saveWorker(admin.client, { full_name: uniq("To Archive") }, [welder]);
    expectDenied(await admin.client.rpc("archive_worker", { p_worker_id: id, p_reason: "" }));
    expect((await admin.client.rpc("archive_worker", { p_worker_id: id, p_reason: "Moved abroad" })).error).toBeNull();
    expectDenied(await saveWorker(contributor.client, { full_name: "Changed" }, [welder], { id: id as string }));
    expect((await admin.client.rpc("restore_worker", { p_worker_id: id })).error).toBeNull();
  });

  it("requires a name and at least one skill", async () => {
    expectDenied(await saveWorker(admin.client, { full_name: "  " }, [welder]));
    expectDenied(await saveWorker(admin.client, { full_name: uniq("No Skill") }, []));
  });

  it("detects a stale edit instead of silently overwriting", async () => {
    const { data: row } = await admin.client.from("workers").select("updated_at,full_name").eq("id", workerId).single();
    await saveWorker(contributor.client, { full_name: row!.full_name, notes: "first" }, [welder], { id: workerId });
    const res = await saveWorker(admin.client, { full_name: row!.full_name, notes: "second" }, [welder],
      { id: workerId, expected: row!.updated_at });
    expect(expectDenied(res).code).toBe("40001");
  });

  it("availability confirmation uses server time and the real user", async () => {
    const { data: id } = await saveWorker(contributor.client,
      { full_name: uniq("Confirm Me"), confirm_availability: true }, [welder]);
    const { data: w } = await admin.client.from("workers")
      .select("availability_confirmed_at, availability_confirmed_by").eq("id", id).single();
    expect(w!.availability_confirmed_by).toBe(contributor.id);
    expect(Math.abs(Date.now() - Date.parse(w!.availability_confirmed_at))).toBeLessThan(60_000);
    // Backdating through a direct update is overridden by the database.
    await contributor.client.from("workers").update({ availability_confirmed_at: "2020-01-01T00:00:00Z" }).eq("id", id);
    const { data: w2 } = await admin.client.from("workers").select("availability_confirmed_at").eq("id", id).single();
    expect(new Date(w2!.availability_confirmed_at).getFullYear()).toBeGreaterThan(2020);
  });
});

describe("profiles and roles", () => {
  it("users cannot promote or reactivate themselves", async () => {
    expectDenied(await viewer.client.from("profiles").update({ role: "admin" }).eq("id", viewer.id));
    expectDenied(await viewer.client.from("profiles").update({ active: true }).eq("id", viewer.id));
    const { data } = await service.from("profiles").select("role").eq("id", viewer.id).single();
    expect(data!.role).toBe("viewer");
  });

  it("users edit their own display name only", async () => {
    const own = await viewer.client.from("profiles").update({ display_name: "Victor V." }).eq("id", viewer.id).select();
    expect(own.data).toHaveLength(1);
    const other = await viewer.client.from("profiles").update({ display_name: "Hacked" }).eq("id", admin.id).select();
    expect(other.data).toEqual([]);
  });

  it("non-admins see only their own profile; Admin sees all", async () => {
    const { data: mine } = await contributor.client.from("profiles").select("id");
    expect(mine!.map((p) => p.id)).toEqual([contributor.id]);
    const { data: all } = await admin.client.from("profiles").select("id");
    expect(all!.length).toBeGreaterThanOrEqual(3);
  });

  it("only Admin edits the skill dictionary", async () => {
    expectDenied(await contributor.client.from("skills").insert({ label: uniq("Skill") }));
    expect((await admin.client.from("skills").insert({ label: uniq("Skill") })).error).toBeNull();
  });
});

describe("events and duplicates", () => {
  it("records worker events with the session's actor and refuses client writes", async () => {
    const { data } = await viewer.client.from("events").select("*").eq("entity_id", workerId).order("id");
    expect(data![0]).toMatchObject({ action: "worker.created", actor_id: admin.id, actor_name: "Ana Admin" });
    expectDenied(await admin.client.from("events").insert({ action: "x", entity_type: "x", summary: "fake" }));
    const upd = await admin.client.from("events").update({ summary: "x" }).eq("id", data![0].id).select();
    expect(upd.error ?? (upd.data as []).length === 0).toBeTruthy();
  });

  it("flags likely duplicates by phone and similar name without merging", async () => {
    const phone = `0917${Math.floor(1_000_000 + Math.random() * 8_999_999)}`;
    const name = uniq("Pedro Penduko");
    const { data: id } = await saveWorker(admin.client, { full_name: name, phone }, [welder]);
    const { data } = await contributor.client.rpc("find_worker_duplicates", {
      p_name: "Somebody Else", p_phone: `+63 ${phone.slice(1)}`, p_email: null, p_exclude: null,
    });
    expect(data!.some((d: { id: string; reason: string }) => d.id === id && d.reason === "Same phone number")).toBe(true);
    const { data: byName } = await contributor.client.rpc("find_worker_duplicates", {
      p_name: name.toUpperCase(), p_phone: null, p_email: null, p_exclude: null,
    });
    expect(byName!.some((d: { id: string }) => d.id === id)).toBe(true);
    // Excluding the record itself (editing) does not flag it.
    const { data: self } = await contributor.client.rpc("find_worker_duplicates", {
      p_name: name, p_phone: phone, p_email: null, p_exclude: id,
    });
    expect(self!.some((d: { id: string }) => d.id === id)).toBe(false);
  });
});
