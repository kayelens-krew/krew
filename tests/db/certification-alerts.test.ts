/** Certification expiry alerts (migration 0017). */
import { beforeAll, describe, expect, it } from "vitest";
import { createUser, saveWorker, service, skillId, sql, uniq, type TestUser } from "./helpers";

let admin: TestUser;
let contributor: TestUser;
let viewer: TestUser;
let deployerEditing: TestUser;
let deployerPlain: TestUser;
let welding: string;

beforeAll(async () => {
  [admin, contributor, viewer, deployerEditing, deployerPlain] = await Promise.all([
    createUser("admin"), createUser("contributor"), createUser("viewer"), createUser("deployer"), createUser("deployer"),
  ]);
  await service.from("profiles").update({ can_contribute: true }).eq("id", deployerEditing.id);
  welding = await skillId("Welder");
});

/** Manila date `days` from today, as YYYY-MM-DD. */
async function day(days: number) {
  const [r] = await sql<{ d: string }>("select to_char((now() at time zone 'Asia/Manila')::date + $1::int, 'YYYY-MM-DD') as d", [days]);
  return r.d;
}

async function workerWith(certs: { name: string; expires_on: string | null }[]) {
  const name = uniq("Cert Worker");
  const { data, error } = await saveWorker(contributor.client, { full_name: name, availability: "available", certifications: certs }, [welding]);
  if (error) throw error;
  return { id: data as string, name };
}

const runAlerts = async () => (await sql<{ n: number }>("select private.send_certification_alerts() as n"))[0].n;
const alertsFor = async (workerId: string) =>
  (await service.from("events").select("id, summary, details").eq("action", "certification.expiring").eq("entity_id", workerId)
    .order("id")).data ?? [];

describe("certification expiry alerts", () => {
  it("lists what's expiring soon or recently expired, for anyone with access", async () => {
    const w = await workerWith([
      { name: "NC II Welding", expires_on: await day(12) },
      { name: "Safety Orientation", expires_on: await day(-3) },
      { name: "Far Off", expires_on: await day(200) },
      { name: "Long Expired", expires_on: await day(-90) },
      { name: "No Expiry", expires_on: null },
    ]);
    const { data, error } = await viewer.client.rpc("expiring_certifications", { p_days: 30 });
    expect(error).toBeNull();
    const mine = (data as { worker_id: string; certification: string; days_left: number }[]).filter((r) => r.worker_id === w.id);
    expect(mine.map((r) => [r.certification, r.days_left])).toEqual([["Safety Orientation", -3], ["NC II Welding", 12]]);
  });

  it("notifies the people who keep worker records at 30 days, 7 days and expiry, once each", async () => {
    const w = await workerWith([{ name: "NC II Welding", expires_on: await day(20) }]);
    await runAlerts();
    let alerts = await alertsFor(w.id);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].summary).toBe(`${w.name}'s NC II Welding expires in 20 days (${new Date(`${await day(20)}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })})`);
    expect(alerts[0].details).toMatchObject({ level: 30, certification: "NC II Welding" });

    const { data: told } = await service.from("notifications").select("recipient_id").eq("event_id", alerts[0].id);
    const ids = told!.map((n) => n.recipient_id);
    expect(ids).toEqual(expect.arrayContaining([admin.id, contributor.id, deployerEditing.id]));
    expect(ids).not.toContain(viewer.id);
    expect(ids).not.toContain(deployerPlain.id);

    // Running again the same day sends nothing new.
    await runAlerts();
    expect(await alertsFor(w.id)).toHaveLength(1);

    // A week left: one more. Expired: one more.
    await sql("update public.workers set certifications = jsonb_build_array(jsonb_build_object('name', 'NC II Welding', 'expires_on', $2::date)) where id = $1", [w.id, await day(20)]);
    await sql("update private.certification_alerts set expires_on = $2::date where worker_id = $1", [w.id, await day(5)]);
    await sql("update public.workers set certifications = jsonb_build_array(jsonb_build_object('name', 'NC II Welding', 'expires_on', $2::date)) where id = $1", [w.id, await day(5)]);
    await runAlerts();
    alerts = await alertsFor(w.id);
    expect(alerts.map((a) => (a.details as { level: number }).level)).toEqual([30, 7]);
    expect(alerts[1].summary).toContain("expires in 5 days");

    await sql("update private.certification_alerts set expires_on = $2::date where worker_id = $1", [w.id, await day(-1)]);
    await sql("update public.workers set certifications = jsonb_build_array(jsonb_build_object('name', 'NC II Welding', 'expires_on', $2::date)) where id = $1", [w.id, await day(-1)]);
    await runAlerts();
    alerts = await alertsFor(w.id);
    expect(alerts.map((a) => (a.details as { level: number }).level)).toEqual([30, 7, 0]);
    expect(alerts[2].summary).toContain("expired 1 day ago");
  });

  it("catches up with only the most urgent level when days were missed, and skips archived workers", async () => {
    const late = await workerWith([{ name: "First Aid", expires_on: await day(3) }]);
    await runAlerts();
    expect((await alertsFor(late.id)).map((a) => (a.details as { level: number }).level)).toEqual([7]);

    const gone = await workerWith([{ name: "First Aid", expires_on: await day(3) }]);
    await sql("update public.workers set archived_at = now(), archived_reason = 'left' where id = $1", [gone.id]);
    await runAlerts();
    expect(await alertsFor(gone.id)).toEqual([]);
  });

  it("isn't callable through the API", async () => {
    const { error } = await admin.client.rpc("send_certification_alerts");
    expect(error).not.toBeNull();
  });
});
