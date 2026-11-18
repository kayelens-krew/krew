/**
 * Set password (set-password Edge Function). Accounts are added by email invite
 * (tests/db/invites.test.ts); here they're made directly with the secret key.
 * Needs `supabase functions serve`.
 */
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

/** An active Viewer with a username sign-in, as an accepted invite leaves it. */
async function usernameAccount(username: string, name: string, password: string) {
  const { data, error } = await service.auth.admin.createUser({
    email: `${username}@accounts.kayelens.internal`, password, email_confirm: true, user_metadata: { display_name: name },
  });
  if (error || !data.user) throw error ?? new Error("createUser failed");
  const { error: pErr } = await service.from("profiles").update({ role: "viewer", active: true }).eq("id", data.user.id);
  if (pErr) throw pErr;
  return data.user.id;
}

async function setPassword(client: SupabaseClient, body: Record<string, unknown>) {
  const { data, error } = await client.functions.invoke("set-password", { body });
  if (!error) return { status: 200, body: data as Record<string, unknown> };
  const res = (error as { context?: Response }).context;
  return { status: res?.status ?? 0, body: res ? await res.json() : { error: String(error) } };
}

describe("setting a new password from the site", () => {
  it("an Admin sets someone's password; the old one stops working; it's recorded and they're told", async () => {
    const username = newUsername();
    const oldPw = goodPassword();
    const id = await usernameAccount(username, "Pia Reset", oldPw);
    const newPw = goodPassword();
    expect(await setPassword(admin.client, { userId: id, password: newPw })).toMatchObject({ status: 200, body: { recorded: true } });

    const email = `${username}@accounts.kayelens.internal`;
    expect((await anonClient().auth.signInWithPassword({ email, password: oldPw })).error).not.toBeNull();
    const fresh = anonClient();
    expect((await fresh.auth.signInWithPassword({ email, password: newPw })).error).toBeNull();

    const { data: ev } = await service.from("events").select("actor_id").eq("entity_id", id).eq("action", "user.password_reset");
    expect(ev).toEqual([{ actor_id: admin.id }]);
    const { data: notes } = await fresh.from("my_notifications").select("action").eq("action", "user.password_reset");
    expect(notes).toHaveLength(1);
  });

  it("signs the person out everywhere: an existing session loses access at once and can't be renewed", async () => {
    const username = newUsername();
    const oldPw = goodPassword();
    const id = await usernameAccount(username, "Rico Devices", oldPw);
    const email = `${username}@accounts.kayelens.internal`;
    const phone = anonClient();
    expect((await phone.auth.signInWithPassword({ email, password: oldPw })).error).toBeNull();
    expect((await phone.from("workers").select("id").limit(1)).data).toHaveLength(1);

    // JWT iat has 1-second resolution; keep the old token clearly older than the reset.
    await new Promise((r) => setTimeout(r, 1100));
    const newPw = goodPassword();
    expect(await setPassword(admin.client, { userId: id, password: newPw })).toMatchObject({ status: 200, body: { signedOut: true } });

    // Same access token, still unexpired: the database now refuses it.
    expect((await phone.from("workers").select("id").limit(1)).data).toEqual([]);
    const { data: p } = await phone.from("profiles").select("sessions_revoked_at").eq("id", id).single();
    expect(p!.sessions_revoked_at).not.toBeNull();
    // And it can't get a new one.
    expect((await phone.auth.refreshSession()).error).not.toBeNull();

    // Signing in again with the new password works normally.
    const fresh = anonClient();
    expect((await fresh.auth.signInWithPassword({ email, password: newPw })).error).toBeNull();
    expect((await fresh.from("workers").select("id").limit(1)).data).toHaveLength(1);
  });

  it("refuses non-Admins, signed-out callers, your own account and weak passwords", async () => {
    const username = newUsername();
    const id = await usernameAccount(username, "Guarded", goodPassword());
    expect((await setPassword(contributor.client, { userId: id, password: goodPassword() })).status).toBe(403);
    expect((await setPassword(anonClient(), { userId: id, password: goodPassword() })).status).toBe(401);
    expect((await setPassword(admin.client, { userId: admin.id, password: goodPassword() })).body.error).toMatch(/Your profile/);
    expect((await setPassword(admin.client, { userId: id, password: "short" })).status).toBe(400);
    expect((await setPassword(admin.client, { userId: id, password: `${username}-123` })).status).toBe(400);
    expect((await setPassword(admin.client, { userId: "00000000-0000-4000-8000-00000000abcd", password: goodPassword() })).status).toBe(404);
    // Direct calls to the recording function follow the same Admin rules.
    expect((await contributor.client.rpc("record_password_reset", { p_user_id: id })).error).not.toBeNull();
  });
});
