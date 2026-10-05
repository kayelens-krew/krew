import { beforeAll, describe, expect, it } from "vitest";
import { backdateConfirmation, createUser, expectDenied, saveWorker, skillId, uniq, type TestUser } from "./helpers";

let admin: TestUser;
let contributor: TestUser;
let viewer: TestUser;
let surveyor: string;
let driver: string;
const tag = uniq("Zz");
const ids: Record<string, string> = {};
const start = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);

/** Insert a worker, then force its confirmation age (setup only, via service role). */
async function worker(key: string, w: Record<string, unknown>, skills: string[], confirmedDaysAgo: number | null,
  areas: { province: string; city?: string }[] = []) {
  const { data, error } = await saveWorker(admin.client, { full_name: `${tag} ${key}`, ...w }, skills, { areas });
  if (error) throw error;
  ids[key] = data as string;
  const confirmed = confirmedDaysAgo == null ? null : new Date(Date.now() - confirmedDaysAgo * 86_400_000).toISOString();
  await backdateConfirmation(ids[key], confirmed);
}

beforeAll(async () => {
  [admin, contributor, viewer] = await Promise.all([
    createUser("admin"), createUser("contributor"), createUser("viewer"),
  ]);
  // Rare skills keep fixtures isolated from seed data and other test files.
  surveyor = await skillId("Surveyor");
  driver = await skillId("Driver");

  await worker("SameCity", { province: "Tarlac", city: "Capas", phone: "0917 111 0001", experience_years: 3 }, [surveyor, driver], 1);
  await worker("Area", { province: "Pampanga", city: "Angeles", experience_years: 9 }, [surveyor, driver], 2, [{ province: "Tarlac", city: "Capas" }]);
  await worker("ProvTravel", { province: "Tarlac", city: "Paniqui", willing_to_travel: true, experience_years: 1 }, [surveyor, driver], 0);
  await worker("Prov", { province: "Tarlac", city: "Gerona", experience_years: 20 }, [surveyor, driver], 0);
  await worker("Far", { province: "Cebu", city: "Cebu City" }, [surveyor, driver], 0);
  await worker("Stale", { province: "Tarlac", city: "Capas" }, [surveyor, driver], 30);
  await worker("Never", { province: "Tarlac", city: "Capas" }, [surveyor, driver], null);
  await worker("Unavailable", { province: "Tarlac", city: "Capas", availability: "unavailable" }, [surveyor, driver], 0);
  await worker("Later", { province: "Tarlac", city: "Capas",
    available_from: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) }, [surveyor, driver], 0);
  await worker("OneSkill", { province: "Tarlac", city: "Capas" }, [surveyor], 0);
});

type Hit = { id: string; full_name: string; location_reason: string; contact_ready: boolean };
const mine = (rows: Hit[]) => rows.filter((r) => r.full_name.startsWith(tag));

async function match(client = viewer.client, extra: Record<string, unknown> = {}) {
  const { data, error } = await client.rpc("match_workers", {
    p_skill_ids: [surveyor, driver], p_start_date: start, p_province: "Tarlac", p_city: "Capas", ...extra,
  });
  if (error) throw error;
  return data as { matches: Hit[]; needs_confirmation: Hit[]; totals: Record<string, number>; fresh_days: number };
}

describe("matching", () => {
  it("ranks by explicit location relationship and explains it", async () => {
    const r = await match();
    expect(mine(r.matches).map((m) => [m.full_name.replace(`${tag} `, ""), m.location_reason])).toEqual([
      ["SameCity", "Same city"],
      ["Area", "Preferred work area"],
      ["ProvTravel", "Same province · Willing to travel"],
      ["Prov", "Same province"],
      ["Far", "Other area · Not willing to travel"],
    ]);
    expect(mine(r.matches)[0].contact_ready).toBe(true);
    expect(mine(r.matches)[1].contact_ready).toBe(false);
    expect(JSON.stringify(r)).not.toMatch(/distance|score|percent/i);
  });

  it("puts stale and never-confirmed availability in a separate group", async () => {
    const r = await match();
    expect(mine(r.needs_confirmation).map((m) => m.full_name.replace(`${tag} `, "")).sort()).toEqual(["Never", "Stale"]);
    expect(mine(r.matches).some((m) => /Stale|Never/.test(m.full_name))).toBe(false);
  });

  it("never relaxes required skills, explicit unavailability or start date", async () => {
    const r = await match();
    const all = [...mine(r.matches), ...mine(r.needs_confirmation)].map((m) => m.full_name);
    expect(all.some((n) => /OneSkill|Unavailable|Later/.test(n))).toBe(false);
    expect(r.totals.not_available).toBeGreaterThanOrEqual(1);
    expect(r.totals.later_start).toBeGreaterThanOrEqual(1);
    // With a start date after Later's available-from date, it becomes a match.
    const late = await match(viewer.client, { p_start_date: new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10) });
    expect(mine(late.matches).some((m) => m.full_name.endsWith("Later"))).toBe(true);
  });

  it("requires a skill and a start date", async () => {
    expectDenied(await viewer.client.rpc("match_workers", { p_skill_ids: [], p_start_date: start }));
    expectDenied(await viewer.client.rpc("match_workers", { p_skill_ids: [surveyor], p_start_date: null }));
  });

  it("anonymous callers cannot match", async () => {
    const { anonClient } = await import("./helpers");
    expectDenied(await anonClient().rpc("match_workers", { p_skill_ids: [surveyor], p_start_date: start }));
  });
});

describe("availability confirmation and freshness setting", () => {
  it("Contributor confirms availability; Viewer cannot", async () => {
    expectDenied(await viewer.client.rpc("confirm_worker_availability", { p_worker_id: ids.Stale }));
    expect((await contributor.client.rpc("confirm_worker_availability", { p_worker_id: ids.Stale })).error).toBeNull();
    const { data } = await viewer.client.from("worker_directory").select("needs_confirmation, availability_confirmed_by").eq("id", ids.Stale).single();
    expect(data).toMatchObject({ needs_confirmation: false, availability_confirmed_by: contributor.id });
    const r = await match();
    expect(mine(r.matches).some((m) => m.full_name.endsWith("Stale"))).toBe(true);
  });

  it("only Admin changes the freshness window, within bounds", async () => {
    expect((await contributor.client.from("app_settings").update({ value: 30 }).eq("key", "availability_fresh_days").select()).data).toEqual([]);
    expectDenied(await admin.client.from("app_settings").update({ value: 0 }).eq("key", "availability_fresh_days"));
    expectDenied(await admin.client.from("app_settings").update({ value: "abc" }).eq("key", "availability_fresh_days"));
    expect((await admin.client.from("app_settings").update({ value: 45 }).eq("key", "availability_fresh_days")).error).toBeNull();
    try {
      // 30-day-old confirmation now counts as fresh.
      await backdateConfirmation(ids.Never, new Date(Date.now() - 30 * 86_400_000).toISOString());
      const r = await match();
      expect(r.fresh_days).toBe(45);
      expect(mine(r.matches).some((m) => m.full_name.endsWith("Never"))).toBe(true);
    } finally {
      await admin.client.from("app_settings").update({ value: 7 }).eq("key", "availability_fresh_days");
    }
  });
});

describe("parser source retention", () => {
  it("saves the original message with the worker in one transaction", async () => {
    const { data: id, error } = await contributor.client.rpc("save_worker", {
      p_worker: { full_name: uniq("Parsed Person") }, p_skill_ids: [surveyor], p_primary_skill_id: surveyor,
      p_work_areas: [], p_worker_id: null, p_expected_updated_at: null,
      p_source: { original_text: "ako si Parsed, surveyor", message_date: "2026-10-05", parser_version: "parser-1.0.0",
        evidence: { full_name: "ako si Parsed" }, warnings: [{ field: "phone", message: "No phone found" }] },
    });
    expect(error).toBeNull();
    const { data } = await viewer.client.from("worker_intake_sources").select("*").eq("worker_id", id);
    expect(data).toHaveLength(1);
    expect(data![0]).toMatchObject({ parser_version: "parser-1.0.0", created_by: contributor.id });
  });

  it("Viewer cannot write intake sources", async () => {
    expectDenied(await viewer.client.from("worker_intake_sources").insert({
      worker_id: ids.SameCity, original_text: "x", message_date: "2026-10-05", parser_version: "x",
    }));
  });
});
