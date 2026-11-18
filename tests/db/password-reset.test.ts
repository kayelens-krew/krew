/**
 * Forgot password by email (account-email Edge Function, migration 0019). Needs
 * `supabase functions serve --env-file supabase/functions/.env` with SMTP pointed at the
 * local Mailpit (README → Email invites); the tests read the real emails there.
 */
import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { anonClient, createUser, expectDenied, service, type TestUser } from "./helpers";

const MAILPIT = "http://127.0.0.1:55324";
const DOMAIN = "accounts.kayelens.internal";
let admin: TestUser;
let contributor: TestUser;

beforeAll(async () => {
  [admin, contributor] = await Promise.all([createUser("admin"), createUser("contributor")]);
});

// Every test request comes from this machine: clear the per-network limit between tests.
beforeEach(async () => { await service.from("password_reset_requests").delete().gte("id", 0); });

const goodPassword = () => `Pw-${randomUUID()}`;

/** A Viewer with a username sign-in and (optionally) an email set by the Admin. */
async function account(withEmail = true) {
  const username = `r-${randomUUID().slice(0, 10)}`;
  const password = goodPassword();
  const email = `${username}@gmail.com`;
  const { data, error } = await service.auth.admin.createUser({ email: `${username}@${DOMAIN}`, password, email_confirm: true });
  if (error || !data.user) throw error;
  await service.from("profiles").update({ role: "viewer", active: true }).eq("id", data.user.id);
  if (withEmail) {
    const r = await admin.client.rpc("set_contact_email", { p_user_id: data.user.id, p_email: `  ${email.toUpperCase()} ` });
    if (r.error) throw r.error;
  }
  return { id: data.user.id, username, password, email };
}

async function call(client: SupabaseClient, body: Record<string, unknown>) {
  const { data, error } = await client.functions.invoke("account-email", { body });
  if (!error) return { status: 200, body: data as Record<string, unknown> };
  const res = (error as { context?: Response }).context;
  return { status: res?.status ?? 0, body: res ? await res.json() : { error: String(error) } };
}

async function messages(to: string) {
  const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
  return ((await res.json()) as { messages: { ID: string }[] }).messages;
}

/** The newest reset link Mailpit got for this address. */
async function resetToken(to: string, notId?: string) {
  for (let i = 0; i < 40; i++) {
    const [latest] = await messages(to);
    if (latest && latest.ID !== notId) {
      const full = (await (await fetch(`${MAILPIT}/api/v1/message/${latest.ID}`)).json()) as { Text: string; Subject: string };
      return { id: latest.ID, subject: full.Subject, text: full.Text, token: full.Text.match(/\/reset-password\?token=([A-Za-z0-9_-]+)/)?.[1] ?? "" };
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No reset email for ${to}`);
}

describe("Admins set the email reset links go to", () => {
  it("only Admins, valid and unique addresses, lowercased; recorded", async () => {
    const a = await account();
    const { data } = await service.from("profiles").select("contact_email").eq("id", a.id).single();
    expect(data!.contact_email).toBe(a.email);
    expectDenied(await contributor.client.rpc("set_contact_email", { p_user_id: a.id, p_email: "x@gmail.com" }));
    expect((await admin.client.rpc("set_contact_email", { p_user_id: a.id, p_email: "not-an-email" })).error?.message).toMatch(/valid email/);
    const b = await account(false);
    expect((await admin.client.rpc("set_contact_email", { p_user_id: b.id, p_email: a.email })).error?.message).toMatch(/already uses/);
    const { data: ev } = await service.from("events").select("actor_id").eq("entity_id", a.id).eq("action", "user.email_changed");
    expect(ev).toEqual([{ actor_id: admin.id }]);
  });
});

describe("forgot password by email", () => {
  it("emails a one-time link by username; the new password works, the old one and old sessions don't", async () => {
    const a = await account();
    const phone = anonClient();
    await phone.auth.signInWithPassword({ email: `${a.username}@${DOMAIN}`, password: a.password });
    await new Promise((r) => setTimeout(r, 1100)); // JWT iat has 1-second resolution

    expect(await call(anonClient(), { action: "forgot", login: a.username.toUpperCase() })).toEqual({ status: 200, body: { ok: true } });
    const mail = await resetToken(a.email);
    expect(mail.subject).toBe("Reset your KREW password");
    expect(mail.text).toContain(`Hi ${a.username},`);
    expect(mail.token).toHaveLength(43);
    expect(await call(anonClient(), { action: "check", token: mail.token })).toEqual({ status: 200, body: { username: a.username } });

    // A refused password doesn't use up the link.
    expect((await call(anonClient(), { action: "reset", token: mail.token, password: "short" })).status).toBe(400);
    expect((await call(anonClient(), { action: "reset", token: mail.token, password: `${a.username}-x1` })).status).toBe(400);
    const newPw = goodPassword();
    expect(await call(anonClient(), { action: "reset", token: mail.token, password: newPw })).toEqual({ status: 200, body: { username: a.username } });

    expect((await anonClient().auth.signInWithPassword({ email: `${a.username}@${DOMAIN}`, password: a.password })).error).not.toBeNull();
    expect((await anonClient().auth.signInWithPassword({ email: `${a.username}@${DOMAIN}`, password: newPw })).error).toBeNull();
    expect((await phone.from("workers").select("id").limit(1)).data).toEqual([]);
    expect((await call(anonClient(), { action: "reset", token: mail.token, password: goodPassword() })).status).toBe(410);

    const { data: ev } = await service.from("events").select("actor_id, summary").eq("entity_id", a.id).eq("action", "user.password_reset_by_email");
    expect(ev).toEqual([{ actor_id: a.id, summary: expect.stringContaining("reset their password with an emailed link") }]);
  });

  it("works by email too; only the newest link works; at most 3 an hour", async () => {
    const a = await account();
    await call(anonClient(), { action: "forgot", login: a.email });
    const first = await resetToken(a.email);
    await call(anonClient(), { action: "forgot", login: a.username });
    const second = await resetToken(a.email, first.id);
    expect((await call(anonClient(), { action: "check", token: first.token })).status).toBe(410);
    expect((await call(anonClient(), { action: "check", token: second.token })).status).toBe(200);

    await call(anonClient(), { action: "forgot", login: a.username });
    await resetToken(a.email, second.id);
    const before = (await messages(a.email)).length;
    expect(await call(anonClient(), { action: "forgot", login: a.username })).toEqual({ status: 200, body: { ok: true } });
    await new Promise((r) => setTimeout(r, 1500));
    expect((await messages(a.email)).length).toBe(before);
  });

  it("gives the same answer for unknown logins, accounts without email and suspended accounts, and sends nothing", async () => {
    const noEmail = await account(false);
    const suspended = await account();
    await service.from("profiles").update({ active: false }).eq("id", suspended.id);
    for (const login of [`nobody-${randomUUID().slice(0, 6)}`, `nobody-${randomUUID().slice(0, 6)}@gmail.com`, noEmail.username, suspended.username]) {
      expect(await call(anonClient(), { action: "forgot", login })).toEqual({ status: 200, body: { ok: true } });
    }
    await new Promise((r) => setTimeout(r, 1500));
    expect(await messages(suspended.email)).toEqual([]);
    const { count } = await service.from("password_reset_tokens").select("id", { count: "exact", head: true }).in("user_id", [noEmail.id, suspended.id]);
    expect(count).toBe(0);
    expect((await call(anonClient(), { action: "check", token: "made-up" })).status).toBe(410);
  });

  it("changing the email turns off links sent to the old one", async () => {
    const a = await account();
    await call(anonClient(), { action: "forgot", login: a.username });
    const mail = await resetToken(a.email);
    expect((await admin.client.rpc("set_contact_email", { p_user_id: a.id, p_email: `new-${a.email}` })).error).toBeNull();
    expect((await call(anonClient(), { action: "check", token: mail.token })).status).toBe(410);
  });
});
