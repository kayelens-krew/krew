import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { anonClient, createUser, service, type TestUser } from "./helpers";

let admin: TestUser;
let contributor: TestUser;

beforeAll(async () => {
  [admin, contributor] = await Promise.all([createUser("admin", { name: "Ana Admin" }), createUser("contributor")]);
});

const newUsername = () => `t-${randomUUID().slice(0, 10)}`;
const goodPassword = () => `Pw-${randomUUID()}`;

/** Calls the Edge Function; returns HTTP status and JSON body for both success and error. */
async function createAccount(client: SupabaseClient, body: Record<string, unknown>) {
  const { data, error } = await client.functions.invoke("create-account", { body });
  if (!error) return { status: 200, body: data as Record<string, unknown> };
  const res = (error as { context?: Response }).context;
  return { status: res?.status ?? 0, body: res ? await res.json() : { error: String(error) } };
}

describe("adding accounts from the site", () => {
  it("an Admin creates a username account that can sign in with the chosen role and access", async () => {
    const username = newUsername();
    const password = goodPassword();
    const r = await createAccount(admin.client, { username, name: "Marites Cruz", password, role: "contributor" });
    expect(r).toMatchObject({ status: 200, body: { username } });

    const { data: p } = await service.from("profiles").select("email, display_name, role, active").eq("id", r.body.id).single();
    expect(p).toEqual({ email: `${username}@accounts.kayelens.internal`, display_name: "Marites Cruz", role: "contributor", active: true });

    const fresh = anonClient();
    expect((await fresh.auth.signInWithPassword({ email: `${username}@accounts.kayelens.internal`, password })).error).toBeNull();
    expect((await fresh.from("workers").select("id").limit(1)).data).toHaveLength(1);

    // The history shows the Admin made the role and access changes.
    const { data: ev } = await service.from("events").select("action, actor_id").eq("entity_id", r.body.id)
      .in("action", ["user.role_changed", "user.activated"]);
    expect(ev!.map((e) => e.action).sort()).toEqual(["user.activated", "user.role_changed"]);
    expect(ev!.every((e) => e.actor_id === admin.id)).toBe(true);
  });

  it("refuses non-Admins and signed-out callers", async () => {
    const body = { username: newUsername(), name: "Nope", password: goodPassword(), role: "viewer" };
    expect((await createAccount(contributor.client, body)).status).toBe(403);
    expect((await createAccount(anonClient(), body)).status).toBe(401);
    const { data } = await service.from("profiles").select("id").eq("email", `${body.username}@accounts.kayelens.internal`);
    expect(data).toEqual([]);
  });

  it("refuses taken usernames and weak or invalid input", async () => {
    const username = newUsername();
    expect((await createAccount(admin.client, { username, name: "First", password: goodPassword(), role: "viewer" })).status).toBe(200);
    const again = await createAccount(admin.client, { username, name: "Second", password: goodPassword(), role: "viewer" });
    expect(again.status).toBe(409);
    expect(again.body.error).toMatch(/already taken/);

    const bad = [
      { username: "has space", name: "X", password: goodPassword(), role: "viewer" },
      { username: "someone@gmail.com", name: "X", password: goodPassword(), role: "viewer" },
      { username: newUsername(), name: "X", password: "short", role: "viewer" },
      { username: "maria", name: "X", password: "maria-1234", role: "viewer" },
      { username: newUsername(), name: "", password: goodPassword(), role: "viewer" },
      { username: newUsername(), name: "X", password: goodPassword(), role: "superuser" },
    ];
    for (const b of bad) expect((await createAccount(admin.client, b)).status).toBe(400);
  });
});
