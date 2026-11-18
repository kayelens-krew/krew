// The emailed invite link (/join?token=…). No session needed: the token is the proof.
//
//   { action: "check", token }  → { email, role, invitedBy }   who the link is for
//   { action: "accept", token, name, username, password } → { username }
//
// Accept claims the invite first, so a link works once even if submitted twice. If
// the account can't be made (say, the username is taken) the claim is released and
// the same link can be tried again. The role and access come from the invite.
// The browser then signs in with the username and password the person just chose.
import { env, readBody, reply, serviceClient, cors } from "../_shared/http.ts";
import { hashToken } from "../_shared/tokens.ts";

const DOMAIN = "accounts.kayelens.internal"; // same as src/lib/accounts.ts
const USERNAME = /^[a-z0-9._-]{2,40}$/;
const GONE = "This invite link has expired or was already used. Ask an Admin to send you a new one.";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "Use POST." });
  const e = env();
  if (!e) return reply(500, { error: "The server isn't set up for invites." });
  const body = await readBody(req);
  const token = String(body?.token ?? "");
  if (!body || !token) return reply(400, { error: GONE });
  const admin = serviceClient(e);
  const hash = await hashToken(token);
  const now = new Date().toISOString();

  if (body.action === "check") {
    const { data: invite, error: lookupError } = await admin.from("account_invites").select("email, role, invited_by")
      .eq("token_hash", hash).is("accepted_at", null).is("cancelled_at", null).gt("expires_at", now).maybeSingle();
    // A failed lookup isn't an expired link: say so, so a broken key or schema shows up
    // (the keep-alive job expects 410 and fails loudly on anything else).
    if (lookupError) {
      console.error("[join] invite lookup failed:", lookupError);
      return reply(500, { error: "Couldn't check this invite. Try again in a moment." });
    }
    if (!invite) return reply(410, { error: GONE });
    const { data: by } = invite.invited_by
      ? await admin.from("profiles").select("display_name").eq("id", invite.invited_by).maybeSingle()
      : { data: null };
    return reply(200, { email: invite.email, role: invite.role, invitedBy: by?.display_name || "An Admin" });
  }

  if (body.action !== "accept") return reply(400, { error: "Unknown action." });
  const username = String(body.username ?? "").trim().toLowerCase();
  const name = String(body.name ?? "").trim().replace(/\s+/g, " ");
  const password = String(body.password ?? "");
  if (!name || name.length > 120) return reply(400, { error: "Enter your name, up to 120 characters." });
  if (!USERNAME.test(username)) return reply(400, { error: "Usernames use 2–40 lowercase letters, numbers, dots, underscores or hyphens." });
  if (password.length < 8) return reply(400, { error: "Use a password of at least 8 characters." });
  if (password.toLowerCase().includes(username)) return reply(400, { error: "The password can't contain the username." });

  const { data: invite } = await admin.from("account_invites").update({ accepted_at: now })
    .eq("token_hash", hash).is("accepted_at", null).is("cancelled_at", null).gt("expires_at", now)
    .select("id, email").maybeSingle();
  if (!invite) return reply(410, { error: GONE });
  const release = () => admin.from("account_invites").update({ accepted_at: null }).eq("id", invite.id);

  const { data: taken } = await admin.from("profiles").select("id").eq("contact_email", invite.email).maybeSingle();
  if (taken) {
    await admin.from("account_invites").update({ accepted_at: null, cancelled_at: now }).eq("id", invite.id);
    return reply(409, { error: "This email already has a KREW account. Sign in, or ask an Admin to set a new password." });
  }

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: `${username}@${DOMAIN}`, password, email_confirm: true,
    user_metadata: { display_name: name, invite_id: invite.id },
  });
  if (createError || !created.user) {
    await release();
    const isTaken = /already.*(registered|exists)|duplicate/i.test(createError?.message ?? "");
    return reply(isTaken ? 409 : 400, {
      error: isTaken ? `The username ${username} is already taken. Choose another.` : "Couldn't set up the account. Try again.",
    });
  }

  const { error: finishError } = await admin.rpc("finish_invite", { p_invite_id: invite.id, p_user_id: created.user.id });
  if (finishError) {
    console.error("[join] finish_invite failed:", finishError);
    await admin.auth.admin.deleteUser(created.user.id).catch(() => undefined);
    await release();
    return reply(500, { error: "Couldn't set up the account. Try again." });
  }
  return reply(200, { username });
});
