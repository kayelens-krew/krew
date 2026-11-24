import { beforeAll, describe, expect, it } from "vitest";
import { createUser, expectDenied, saveWorker, skillId, uniq, type TestUser } from "./helpers";

let admin: TestUser;
let contributor: TestUser;
let viewer: TestUser;
let mason: string;

beforeAll(async () => {
  [admin, contributor, viewer] = await Promise.all([createUser("admin"), createUser("contributor"), createUser("viewer")]);
  mason = await skillId("Mason");
});

// Far-off weeks so other runs don't collide. Mondays.
const FROM = "2031-03-03";
const TO = "2031-03-10";
const plus = (d: string, n: number) => new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10);

describe("week plan", () => {
  it("those who keep worker records set and clear days; Viewers can read but not change them", async () => {
    const { data: w } = await saveWorker(admin.client, { full_name: uniq("Plan Worker") }, [mason]);
    expect((await contributor.client.rpc("set_worker_day", { p_worker_id: w, p_day: FROM, p_status: "free" })).error).toBeNull();
    expect((await contributor.client.rpc("set_worker_day", { p_worker_id: w, p_day: FROM, p_status: "busy" })).error).toBeNull();
    const read = await viewer.client.from("worker_days").select("day, status").eq("worker_id", w);
    expect(read.data).toEqual([{ day: FROM, status: "busy" }]);

    expectDenied(await viewer.client.rpc("set_worker_day", { p_worker_id: w, p_day: FROM, p_status: "free" }));
    expectDenied(await viewer.client.from("worker_days").insert({ worker_id: w, day: plus(FROM, 1), status: "free" }));
    const bad = await admin.client.rpc("set_worker_day", { p_worker_id: w, p_day: FROM, p_status: "maybe" });
    expect(bad.error?.message).toMatch(/Free, Busy or On leave/);

    expect((await admin.client.rpc("set_worker_day", { p_worker_id: w, p_day: FROM, p_status: null })).error).toBeNull();
    expect((await viewer.client.from("worker_days").select("day").eq("worker_id", w)).data).toEqual([]);
  });

  it("copying a week fills the next one and keeps days already set there", async () => {
    const { data: w } = await saveWorker(admin.client, { full_name: uniq("Copy Worker") }, [mason]);
    await admin.client.rpc("set_worker_day", { p_worker_id: w, p_day: FROM, p_status: "free" });
    await admin.client.rpc("set_worker_day", { p_worker_id: w, p_day: plus(FROM, 1), p_status: "leave" });
    await admin.client.rpc("set_worker_day", { p_worker_id: w, p_day: plus(TO, 1), p_status: "busy" });

    const copied = await contributor.client.rpc("copy_worker_week", { p_from_monday: FROM, p_to_monday: TO });
    expect(copied.error).toBeNull();
    expect(copied.data).toBeGreaterThanOrEqual(1);
    const { data } = await admin.client.from("worker_days").select("day, status").eq("worker_id", w).gte("day", TO).order("day");
    expect(data).toEqual([{ day: TO, status: "free" }, { day: plus(TO, 1), status: "busy" }]);

    expectDenied(await viewer.client.rpc("copy_worker_week", { p_from_monday: FROM, p_to_monday: TO }));
  });
});
