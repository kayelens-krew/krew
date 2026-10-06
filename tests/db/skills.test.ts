import { beforeAll, describe, expect, it } from "vitest";
import { createUser, expectDenied, saveWorker, service, uniq, type TestUser } from "./helpers";

let admin: TestUser;
let contributor: TestUser;
let viewer: TestUser;

beforeAll(async () => {
  [admin, contributor, viewer] = await Promise.all([
    createUser("admin", { name: "Sky Admin" }), createUser("contributor"), createUser("viewer"),
  ]);
});

describe("skill dictionary", () => {
  it("Admins add, rename, turn off and reword skills; each change is in the history", async () => {
    const label = uniq("Glazier");
    const { data: s, error } = await admin.client.from("skills").insert({ label }).select("id").single();
    expect(error).toBeNull();
    expect((await admin.client.from("skill_aliases").insert({ skill_id: s!.id, alias: `salamin-${label.slice(-6)}` })).error).toBeNull();
    expect((await admin.client.from("skills").update({ label: `${label} 2` }).eq("id", s!.id)).error).toBeNull();
    expect((await admin.client.from("skills").update({ active: false }).eq("id", s!.id)).error).toBeNull();
    expect((await admin.client.from("skill_aliases").delete().eq("skill_id", s!.id)).error).toBeNull();

    const { data: ev } = await service.from("events").select("action, actor_id").eq("entity_type", "skill").eq("entity_id", s!.id)
      .order("id");
    expect(ev!.map((e) => e.action)).toEqual(["skill.created", "skill.alias_added", "skill.renamed", "skill.deactivated", "skill.alias_removed"]);
    expect(ev!.every((e) => e.actor_id === admin.id)).toBe(true);
  });

  it("names are unique regardless of case, and a word belongs to one skill", async () => {
    const label = uniq("Tinsmith");
    const { data: s } = await admin.client.from("skills").insert({ label }).select("id").single();
    expect((await admin.client.from("skills").insert({ label: label.toUpperCase() })).error?.code).toBe("23505");
    const word = `lata-${label.slice(-6)}`;
    await admin.client.from("skill_aliases").insert({ skill_id: s!.id, alias: word });
    const { data: other } = await admin.client.from("skills").insert({ label: uniq("Other") }).select("id").single();
    expect((await admin.client.from("skill_aliases").insert({ skill_id: other!.id, alias: word })).error?.code).toBe("23505");
  });

  it("Contributors and Viewers can read but not change the dictionary", async () => {
    const { data: s } = await admin.client.from("skills").insert({ label: uniq("Readonly") }).select("id").single();
    for (const u of [contributor, viewer]) {
      expect((await u.client.from("skill_dictionary").select("id").eq("id", s!.id)).data).toHaveLength(1);
      expectDenied(await u.client.from("skills").insert({ label: uniq("Nope") }));
      const upd = await u.client.from("skills").update({ active: false }).eq("id", s!.id).select();
      expect(upd.error !== null || upd.data?.length === 0).toBe(true);
      expectDenied(await u.client.from("skill_aliases").insert({ skill_id: s!.id, alias: `x-${Date.now()}` }));
    }
    const { data } = await service.from("skills").select("active").eq("id", s!.id).single();
    expect(data!.active).toBe(true);
  });

  it("counts only current workers, and turning a skill off keeps it on their profiles", async () => {
    const { data: s } = await admin.client.from("skills").insert({ label: uniq("Counted") }).select("id").single();
    const { data: w1 } = await saveWorker(admin.client, { full_name: uniq("Count One") }, [s!.id]);
    const { data: w2 } = await saveWorker(admin.client, { full_name: uniq("Count Two") }, [s!.id]);
    expect((await admin.client.rpc("archive_worker", { p_worker_id: w2, p_reason: "Left the company" })).error).toBeNull();
    const row = async () => (await viewer.client.from("skill_dictionary").select("workers, active").eq("id", s!.id).single()).data!;
    expect(await row()).toEqual({ workers: 1, active: true });
    await admin.client.from("skills").update({ active: false }).eq("id", s!.id);
    expect(await row()).toEqual({ workers: 1, active: false });
    const { data: kept } = await service.from("worker_skills").select("worker_id").eq("skill_id", s!.id).eq("worker_id", w1);
    expect(kept).toHaveLength(1);
  });
});
