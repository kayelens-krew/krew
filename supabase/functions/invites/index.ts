// Admin: send a batch of email invites, resend one, or cancel one. Listing happens in
// the browser (account_invites is readable by Admins under RLS).
//
//   { action: "send", emails: "a@gmail.com, b@gmail.com", role, canContribute }
//     → { sent: [], skipped: [{ email, reason }], invalid: [], failed: [] }
//   { action: "resend", id }   new link (the old one stops working), emailed again
//   { action: "cancel", id }   the link stops working
//
// An address that already has an account or an open invite is skipped. One that
// couldn't be emailed is cancelled again so it can simply be tried later. Each Admin
// can send INVITES_PER_HOUR emails an hour, resends included, so a stolen session
// can't use our address to send spam.
import { env, readBody, reply, requireAdmin, serviceClient, cors } from "../_shared/http.ts";
import { parseEmailList } from "../_shared/emails.ts";
import { appUrl, mailReady, sendMail } from "../_shared/mail.ts";
import { inviteEmail } from "../_shared/email-templates.ts";
import { expiresIn, INVITE_TTL_MS, newToken } from "../_shared/tokens.ts";

const ROLES = ["admin", "contributor", "viewer", "owner", "deployer"];
const MAX_BATCH = 50; // same as MAX_INVITES in src/lib/invites.ts
const INVITES_PER_HOUR = 100;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "Use POST." });
  const e = env();
  if (!e) return reply(500, { error: "The server isn't set up to send invites." });
  const me = await requireAdmin(req, e);
  if (me instanceof Response) return me;
  if (!mailReady()) return reply(503, { error: "Email isn't set up yet, so invites can't be sent. See README → Email invites." });

  const body = await readBody(req);
  if (!body) return reply(400, { error: "The request wasn't readable." });
  const admin = serviceClient(e);

  const sentThisHour = async () => {
    const { count } = await admin.from("account_invites").select("id", { count: "exact", head: true })
      .eq("sent_by", me.id).gt("sent_at", new Date(Date.now() - 3600_000).toISOString());
    return count ?? 0;
  };
  const limitMessage = (left: number) => left > 0
    ? `You can send ${left} more invite${left === 1 ? "" : "s"} this hour. Send fewer, or try again later.`
    : "You've sent the most invites allowed in an hour. Try again later.";
  const send = (email: string, role: string, raw: string) =>
    sendMail({ to: email, ...inviteEmail(appUrl(`/join?token=${encodeURIComponent(raw)}`), { role, email, invitedBy: me.name }) });

  if (body.action === "send") {
    const role = String(body.role ?? "");
    if (!ROLES.includes(role)) return reply(400, { error: "Choose a role." });
    const canContribute = (role === "owner" || role === "deployer") && body.canContribute === true;
    const { valid, invalid } = parseEmailList(String(body.emails ?? ""));
    if (!valid.length) return reply(400, { error: invalid.length ? `${invalid[0]} isn't an email address.` : "Add at least one email address." });
    if (valid.length > MAX_BATCH) return reply(400, { error: `Invite at most ${MAX_BATCH} people at a time.` });

    const [{ data: taken }, { data: open }] = await Promise.all([
      admin.from("profiles").select("contact_email").in("contact_email", valid),
      admin.from("account_invites").select("email").in("email", valid).is("accepted_at", null).is("cancelled_at", null),
    ]);
    const hasAccount = new Set((taken ?? []).map((r) => r.contact_email as string));
    const invited = new Set((open ?? []).map((r) => r.email as string));
    const toSend = valid.filter((v) => !hasAccount.has(v) && !invited.has(v));
    const left = INVITES_PER_HOUR - await sentThisHour();
    if (toSend.length > left) return reply(429, { error: limitMessage(left) });

    const result = { sent: [] as string[], skipped: [] as { email: string; reason: string }[], invalid, failed: [] as string[] };
    for (const email of valid) {
      if (hasAccount.has(email)) { result.skipped.push({ email, reason: "already has an account" }); continue; }
      if (invited.has(email)) { result.skipped.push({ email, reason: "already invited" }); continue; }
      const token = await newToken();
      const { data: row, error } = await admin.from("account_invites").insert({
        email, role, can_contribute: canContribute, token_hash: token.hash, expires_at: expiresIn(INVITE_TTL_MS),
        invited_by: me.id, sent_by: me.id,
      }).select("id").single();
      if (error || !row) {
        // Another Admin invited the same address a moment ago.
        if (error?.code === "23505") result.skipped.push({ email, reason: "already invited" });
        else result.failed.push(email);
        continue;
      }
      try {
        await send(email, role, token.raw);
        result.sent.push(email);
      } catch (caught) {
        console.error("[invites] email failed:", caught);
        await admin.from("account_invites").update({ cancelled_at: new Date().toISOString() }).eq("id", row.id);
        result.failed.push(email);
      }
    }
    return reply(200, result);
  }

  if (body.action === "resend" || body.action === "cancel") {
    const id = String(body.id ?? "");
    const { data: invite } = await admin.from("account_invites").select("id, email, role")
      .eq("id", id).is("accepted_at", null).is("cancelled_at", null).maybeSingle();
    if (!invite) return reply(410, { error: "This invite was already used or cancelled." });

    if (body.action === "cancel") {
      await admin.from("account_invites").update({ cancelled_at: new Date().toISOString() }).eq("id", invite.id);
      return reply(200, { email: invite.email });
    }
    if (await sentThisHour() >= INVITES_PER_HOUR) return reply(429, { error: limitMessage(0) });
    const token = await newToken();
    // A new token replaces the old one, so only the newest email's link works.
    const { error } = await admin.from("account_invites").update({
      token_hash: token.hash, expires_at: expiresIn(INVITE_TTL_MS), sent_at: new Date().toISOString(), sent_by: me.id,
    }).eq("id", invite.id);
    if (error) return reply(500, { error: "Couldn't make a new link. Try again." });
    try {
      await send(invite.email, invite.role, token.raw);
    } catch (caught) {
      console.error("[invites] resend failed:", caught);
      return reply(502, { error: `Couldn't email ${invite.email}. Check the address, or try again later.` });
    }
    return reply(200, { email: invite.email });
  }

  return reply(400, { error: "Unknown action." });
});
