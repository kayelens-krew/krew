/**
 * Worker photos (private Storage bucket) and past jobs (migration 0014). Permissions are
 * checked with each person's own session; the service client only sets up fixtures.
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { anonClient, createUser, expectDenied, saveWorker, service, skillId, uniq, type TestUser } from "./helpers";

const BUCKET = "worker-photos";
let admin: TestUser;
let contributor: TestUser;
let viewer: TestUser;
let deployer: TestUser;
let mason: string;

// A 1×1 JPEG is enough: the bucket checks the declared type and size, not the pixels.
const jpeg = (type = "image/jpeg") => new Blob([Uint8Array.from([0xff, 0xd8, 0xff, 0xd9])], { type });
const photoPath = (workerId: string) => `${workerId}/${randomUUID()}.jpg`;
const upload = (u: TestUser, path: string, type = "image/jpeg") =>
  u.client.storage.from(BUCKET).upload(path, jpeg(type), { contentType: type, upsert: false });

async function newWorker() {
  const { data, error } = await saveWorker(admin.client, { full_name: uniq("Photo Worker"), phone: "0917 000 4444", province: "Tarlac", city: "Capas" }, [mason]);
  if (error) throw error;
  return data as string;
}

beforeAll(async () => {
  [admin, contributor, viewer, deployer] = await Promise.all([
    createUser("admin"), createUser("contributor"), createUser("viewer"), createUser("deployer"),
  ]);
  mason = await skillId("Mason");
});

describe("worker photos", () => {
  it("anyone who can edit the worker adds a photo; everyone signed in can see it", async () => {
    const worker = await newWorker();
    const path = photoPath(worker);
    expect((await upload(contributor, path)).error).toBeNull();
    const set = await contributor.client.rpc("set_worker_photo", { p_worker_id: worker, p_path: path });
    expect(set.error).toBeNull();
    expect(set.data).toBeNull(); // no previous photo

    const { data: row } = await viewer.client.from("workers").select("photo_path").eq("id", worker).single();
    expect(row!.photo_path).toBe(path);
    const signed = await viewer.client.storage.from(BUCKET).createSignedUrl(path, 60);
    expect(signed.error).toBeNull();
    expect((await fetch(signed.data!.signedUrl)).status).toBe(200);

    const { data: events } = await viewer.client.from("events").select("action").eq("entity_id", worker).eq("action", "worker.photo_changed");
    expect(events).toHaveLength(1);
  });

  it("changing the photo returns the old path, and the old file can then be deleted", async () => {
    const worker = await newWorker();
    const first = photoPath(worker);
    const second = photoPath(worker);
    await upload(contributor, first);
    await contributor.client.rpc("set_worker_photo", { p_worker_id: worker, p_path: first });
    await upload(contributor, second);
    const { data: old } = await contributor.client.rpc("set_worker_photo", { p_worker_id: worker, p_path: second });
    expect(old).toBe(first);
    expect((await contributor.client.storage.from(BUCKET).remove([first])).error).toBeNull();
    const cleared = await contributor.client.rpc("set_worker_photo", { p_worker_id: worker, p_path: null });
    expect(cleared.data).toBe(second);
  });

  it("Viewers, signed-out callers and Deployers without the switch can't add or remove photos", async () => {
    const worker = await newWorker();
    const path = photoPath(worker);
    for (const u of [viewer, deployer]) {
      expect((await upload(u, path)).error).not.toBeNull();
    }
    expect((await anonClient().storage.from(BUCKET).upload(path, jpeg(), { contentType: "image/jpeg" })).error).not.toBeNull();
    await upload(contributor, path);
    for (const u of [viewer, deployer]) {
      expectDenied(await u.client.rpc("set_worker_photo", { p_worker_id: worker, p_path: path }));
      await u.client.storage.from(BUCKET).remove([path]);
    }
    // The file survived the attempted deletes.
    const { data } = await service.storage.from(BUCKET).list(worker);
    expect(data!.map((o) => o.name)).toContain(path.split("/")[1]);
    // Signed-out callers can't read it either.
    expect((await anonClient().storage.from(BUCKET).createSignedUrl(path, 60)).error).not.toBeNull();
  });

  it("the switch lets a Deployer add photos too", async () => {
    const worker = await newWorker();
    const d = await createUser("deployer");
    await admin.client.rpc("set_user_can_contribute", { p_user_id: d.id, p_value: true });
    const path = photoPath(worker);
    expect((await upload(d, path)).error).toBeNull();
    expect((await d.client.rpc("set_worker_photo", { p_worker_id: worker, p_path: path })).error).toBeNull();
  });

  it("refuses files in the wrong place, of the wrong type, or not uploaded", async () => {
    const worker = await newWorker();
    const other = await newWorker();
    expect((await upload(contributor, `${worker}/photo.jpg`)).error).not.toBeNull(); // not our naming
    expect((await upload(contributor, `${worker}/${randomUUID()}.jpg`, "image/gif")).error).not.toBeNull();
    const otherPath = photoPath(other);
    await upload(contributor, otherPath);
    expectDenied(await contributor.client.rpc("set_worker_photo", { p_worker_id: worker, p_path: otherPath }));
    expectDenied(await contributor.client.rpc("set_worker_photo", { p_worker_id: worker, p_path: photoPath(worker) }));
    // The column can't be written directly.
    expectDenied(await contributor.client.from("workers").update({ photo_path: otherPath }).eq("id", worker));
  });
});

describe("past jobs", () => {
  const job = (worker: string, extra: Record<string, unknown> = {}) => ({
    worker_id: worker, project_name: "Clark Warehouse", company: "Acme Builders", site_province: "Pampanga",
    site_city: "Mabalacat", role: "Mason", start_date: "2024-01-15", end_date: "2024-03-01", ...extra,
  });

  it("anyone who can edit the worker adds, changes and removes past jobs; everyone can read them", async () => {
    const worker = await newWorker();
    const ins = await contributor.client.from("worker_past_jobs").insert(job(worker)).select("id").single();
    expect(ins.error).toBeNull();
    const upd = await contributor.client.from("worker_past_jobs").update({ role: "Lead mason" }).eq("id", ins.data!.id).select("role");
    expect(upd.data).toEqual([{ role: "Lead mason" }]);
    const { data: seen } = await viewer.client.from("worker_past_jobs").select("project_name").eq("worker_id", worker);
    expect(seen).toEqual([{ project_name: "Clark Warehouse" }]);
    const del = await contributor.client.from("worker_past_jobs").delete().eq("id", ins.data!.id).select("id");
    expect(del.data).toHaveLength(1);
    const { data: events } = await viewer.client.from("events").select("action").eq("entity_id", worker).like("action", "worker.past_job_%");
    expect(events!.map((e) => e.action).sort()).toEqual(["worker.past_job_added", "worker.past_job_removed", "worker.past_job_updated"]);
  });

  it("Viewers and Deployers without the switch can't change them", async () => {
    const worker = await newWorker();
    const { data: row } = await contributor.client.from("worker_past_jobs").insert(job(worker)).select("id").single();
    for (const u of [viewer, deployer]) {
      expectDenied(await u.client.from("worker_past_jobs").insert(job(worker)));
      const upd = await u.client.from("worker_past_jobs").update({ role: "X" }).eq("id", row!.id).select();
      expect(upd.error !== null || upd.data!.length === 0).toBe(true);
      const del = await u.client.from("worker_past_jobs").delete().eq("id", row!.id).select();
      expect(del.error !== null || del.data!.length === 0).toBe(true);
    }
  });

  it("checks the dates and keeps the job on its worker", async () => {
    const worker = await newWorker();
    const other = await newWorker();
    expectDenied(await contributor.client.from("worker_past_jobs").insert(job(worker, { start_date: "2024-03-01", end_date: "2024-01-01" })));
    expectDenied(await contributor.client.from("worker_past_jobs").insert(job(worker, { project_name: "  " })));
    const { data: row } = await contributor.client.from("worker_past_jobs").insert(job(worker)).select("id").single();
    expectDenied(await contributor.client.from("worker_past_jobs").update({ worker_id: other }).eq("id", row!.id));
  });
});
