import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createUser, saveWorker, uniq, type TestUser } from "./helpers";

let admin: TestUser;
let viewer: TestUser;
let snoop: TestUser;
const channels: [TestUser, RealtimeChannel][] = [];
const today = new Date().toISOString().slice(0, 10);

beforeAll(async () => {
  [admin, viewer, snoop] = await Promise.all([createUser("admin"), createUser("viewer"), createUser("contributor")]);
});

afterAll(async () => {
  await Promise.all(channels.map(([u, c]) => u.client.removeChannel(c)));
});

/** Subscribes `who` to notification rows for `recipientId` and collects what arrives. */
async function listen(who: TestUser, recipientId: string) {
  const got: Record<string, unknown>[] = [];
  await who.client.realtime.setAuth((await who.client.auth.getSession()).data.session!.access_token);
  const channel = who.client.channel(uniq("notes"))
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `recipient_id=eq.${recipientId}` },
      (p) => got.push(p.new));
  channels.push([who, channel]);
  // SUBSCRIBED only means the channel joined. Realtime starts streaming table changes a moment
  // later and says so with a system message; until then an insert can be missed (a CI flake).
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Realtime never confirmed the postgres_changes subscription")), 20_000);
    channel.on("system", {}, (payload: { extension?: string; status?: string; message?: string }) => {
      if (payload.extension !== "postgres_changes") return;
      clearTimeout(timer);
      if (payload.status === "ok") resolve();
      else reject(new Error(payload.message ?? "postgres_changes subscription failed"));
    });
    channel.subscribe((status, err) => {
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") { clearTimeout(timer); reject(err ?? new Error(status)); }
    });
  });
  return got;
}

const until = async (check: () => boolean, ms: number) => {
  const end = Date.now() + ms;
  while (!check() && Date.now() < end) await new Promise((r) => setTimeout(r, 100));
};

describe("live notifications", () => {
  it("pushes a new notification to its recipient only", async () => {
    const own = await listen(viewer, viewer.id);
    const spied = await listen(snoop, viewer.id); // asks for someone else's rows

    const { data: skill } = await admin.client.from("skills").insert({ label: uniq("Live skill") }).select("id").single();
    const { data: w } = await saveWorker(admin.client, { full_name: uniq("Live Worker") }, [skill!.id]);
    const { data: p } = await admin.client.from("projects").insert({ name: uniq("Live Site"), status: "active" }).select("id").single();
    const { error } = await admin.client.rpc("create_assignment", { p_worker_id: w, p_project_id: p!.id, p_skill_id: skill!.id, p_start_date: today, p_end_date: null });
    expect(error).toBeNull();

    await until(() => own.length > 0, 10_000);
    expect(own.length).toBeGreaterThan(0);
    expect(own.every((n) => n.recipient_id === viewer.id)).toBe(true);

    await new Promise((r) => setTimeout(r, 1500));
    expect(spied).toHaveLength(0); // RLS keeps other people's rows away
  }, 60_000);
});
