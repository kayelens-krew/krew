/**
 * Email invites (invites + join Edge Functions, migration 0015). Needs
 * `supabase functions serve --env-file supabase/functions/.env` with SMTP pointed at the
 * local Mailpit (see README → Email invites); each test reads the real email there.
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { anonClient, createUser, service, type TestUser } from "./helpers";

const MAILPIT = "http://127.0.0.1:55324";
const DOMAIN = "accounts.kayelens.internal";

let admin: TestUser;
let contributor: TestUser;

beforeAll(async () => {
  [admin, contributor] = await Promise.all([createUser("admin", { name: "Ana Admin" }), createUser("contributor")]);
});

const newEmail = () => `inv-${randomUUID().slice(0, 8)}@gmail.com`;
const newUsername = () => `j-${randomUUID().slice(0, 10)}`;
const goodPassword = () => `Pw-${randomUUID()}`;

async function call(client: SupabaseClient, fn: string, body: Record<string, unknown>) {
  const { data, error } = await client.functions.invoke(fn, { body });
  if (!error) return { status: 200, body: data as Record<string, unknown> };
  const res = (error as { context?: Response }).context;
  return { status: res?.status ?? 0, body: res ? await res.json() : { error: String(error) } };
}

/** The newest email Mailpit got for this address, waiting briefly for it to arrive. */
async function inbox(to: string, previous?: string) {
  for (let i = 0; i < 40; i++) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
    const { messages } = (await res.json()) as { messages: { ID: string; Subject: string }[] };
    const latest = messages[0];
    if (latest && latest.ID !== previous) {
      const full = (await (await fetch(`${MAILPIT}/api/v1/message/${latest.ID}`)).json()) as { Text: string; HTML: string; Subject: string };
      const token = full.Text.match(/\/join\?token=([A-Za-z0-9_-]+)/)?.[1] ?? "";
      return { id: latest.ID, subject: full.Subject, text: full.Text, html: full.HTML, token };
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No email arrived for ${to}`);
}

describe("email invites", () => {
  it("an Admin invites by email; the person joins with their own username and gets the invite's role", async () => {
    const email = newEmail();
    const sent = await call(admin.client, "invites", { action: "send", emails: `Maria Cruz <${email.toUpperCase()}>`, role: "deployer", canContribute: true });
    expect(sent).toMatchObject({ status: 200, body: { sent: [email], skipped: [], invalid: [], failed: [] } });

    const mail = await inbox(email);
    expect(mail.subject).toBe("Ana Admin invited you to KREW");
    expect(mail.text).toContain("You'll join as a Deployer.");
    expect(mail.text).toContain("http://localhost:5173/join?token=");
    expect(mail.token).toHaveLength(43);

    // The open invite shows in User access (Admins only), without the token.
    const { data: listed } = await admin.client.from("account_invites").select("email, role, can_contribute")
      .eq("email", email).is("accepted_at", null);
    expect(listed).toEqual([{ email, role: "deployer", can_contribute: true }]);
    expect((await contributor.client.from("account_invites").select("id").eq("email", email)).data).toEqual([]);

    const check = await call(anonClient(), "join", { action: "check", token: mail.token });
    expect(check).toEqual({ status: 200, body: { email, role: "deployer", invitedBy: "Ana Admin" } });

    const username = newUsername();
    const password = goodPassword();
    const joined = await call(anonClient(), "join", { action: "accept", token: mail.token, name: "Maria Cruz", username, password });
    expect(joined).toEqual({ status: 200, body: { username } });

    const { data: p } = await service.from("profiles").select("id, email, display_name, role, active, can_contribute, contact_email")
      .eq("email", `${username}@${DOMAIN}`).single();
    expect(p).toMatchObject({ display_name: "Maria Cruz", role: "deployer", active: true, can_contribute: true, contact_email: email });

    const fresh = anonClient();
    expect((await fresh.auth.signInWithPassword({ email: `${username}@${DOMAIN}`, password })).error).toBeNull();
    expect((await fresh.from("workers").select("id").limit(1)).data).toHaveLength(1);

    // History: the inviting Admin's action; Admins are told, and nobody is told they're "waiting".
    const { data: ev } = await service.from("events").select("id, action, actor_id, summary").eq("entity_id", p!.id);
    expect(ev!.map((x) => x.action)).toEqual(["user.joined"]);
    expect(ev![0]).toMatchObject({ actor_id: admin.id, summary: "Maria Cruz joined from an invite as Deployer" });
    const { data: told } = await service.from("notifications").select("recipient_id").eq("event_id", ev![0].id);
    expect(told!.map((n) => n.recipient_id)).toContain(admin.id);

    // The link works once.
    const again = await call(anonClient(), "join", { action: "accept", token: mail.token, name: "X", username: newUsername(), password: goodPassword() });
    expect(again.status).toBe(410);
    expect((await call(anonClient(), "join", { action: "check", token: mail.token })).status).toBe(410);

    // Inviting the same address again is skipped: it has an account now.
    const dup = await call(admin.client, "invites", { action: "send", emails: email, role: "viewer" });
    expect(dup.body).toMatchObject({ sent: [], skipped: [{ email, reason: "already has an account" }] });
  });

  it("a taken username keeps the link usable; resend replaces the link; cancel stops it", async () => {
    const email = newEmail();
    const other = newEmail();
    const sent = await call(admin.client, "invites", { action: "send", emails: `${email}, not-an-email\n${other}; ${email}`, role: "viewer" });
    expect(sent.body).toMatchObject({ sent: [email, other], invalid: ["not-an-email"] });
    const first = await inbox(email);

    // Already invited: skipped, not sent twice.
    const dup = await call(admin.client, "invites", { action: "send", emails: email, role: "viewer" });
    expect(dup.body).toMatchObject({ sent: [], skipped: [{ email, reason: "already invited" }] });

    const takenName = newUsername();
    await service.auth.admin.createUser({ email: `${takenName}@${DOMAIN}`, password: goodPassword(), email_confirm: true });
    const clash = await call(anonClient(), "join", { action: "accept", token: first.token, name: "Jose", username: takenName, password: goodPassword() });
    expect(clash.status).toBe(409);
    expect(clash.body.error).toMatch(/already taken/);
    expect((await call(anonClient(), "join", { action: "check", token: first.token })).status).toBe(200);

    const { data: row } = await service.from("account_invites").select("id").eq("email", email).is("accepted_at", null).single();
    expect((await call(admin.client, "invites", { action: "resend", id: row!.id })).status).toBe(200);
    const second = await inbox(email, first.id);
    expect(second.token).not.toBe(first.token);
    expect((await call(anonClient(), "join", { action: "check", token: first.token })).status).toBe(410);
    expect((await call(anonClient(), "join", { action: "check", token: second.token })).status).toBe(200);

    expect((await call(admin.client, "invites", { action: "cancel", id: row!.id })).status).toBe(200);
    expect((await call(anonClient(), "join", { action: "check", token: second.token })).status).toBe(410);
    expect((await call(admin.client, "invites", { action: "resend", id: row!.id })).status).toBe(410);
  });

  it("refuses non-Admins, signed-out callers, bad tokens and weak input", async () => {
    const body = { action: "send", emails: newEmail(), role: "viewer" };
    expect((await call(contributor.client, "invites", body)).status).toBe(403);
    expect((await call(anonClient(), "invites", body)).status).toBe(401);
    expect((await call(admin.client, "invites", { action: "send", emails: "nobody", role: "viewer" })).status).toBe(400);
    expect((await call(admin.client, "invites", { action: "send", emails: newEmail(), role: "boss" })).status).toBe(400);
    expect((await call(anonClient(), "join", { action: "check", token: "made-up" })).status).toBe(410);

    const email = newEmail();
    await call(admin.client, "invites", { ...body, emails: email });
    const { token } = await inbox(email);
    const username = newUsername();
    for (const bad of [
      { name: "", username, password: goodPassword() },
      { name: "Ok", username: "Bad Name!", password: goodPassword() },
      { name: "Ok", username, password: "short" },
      { name: "Ok", username, password: `${username}-123456` },
    ]) {
      expect((await call(anonClient(), "join", { action: "accept", token, ...bad })).status).toBe(400);
    }
    // None of those used up the link.
    expect((await call(anonClient(), "join", { action: "check", token })).status).toBe(200);
  });
});
