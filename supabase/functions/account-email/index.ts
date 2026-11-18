// Forgot password by email (migration 0019). Public: the emailed token is the proof.
//
//   { action: "forgot", login }            login is a username or an email address.
//       → always { ok: true }, whether or not an account or email exists, so nobody can
//         find out which usernames or addresses are in KREW.
//   { action: "check", token }             → { username } while the link still works
//   { action: "reset", token, password }   → { username }; signs them out everywhere
//
// Limits: 3 links an hour per account, 20 requests per 15 minutes per network.
import { env, readBody, reply, serviceClient, cors } from "../_shared/http.ts";
import { appUrl, mailReady, sendMail } from "../_shared/mail.ts";
import { resetPasswordEmail } from "../_shared/email-templates.ts";
import { expiresIn, hashToken, newToken } from "../_shared/tokens.ts";

const DOMAIN = "accounts.kayelens.internal"; // same as src/lib/accounts.ts
const RESET_TTL_MS = 60 * 60 * 1000;
const PER_ACCOUNT_PER_HOUR = 3;
const PER_NETWORK_PER_15_MIN = 20;
const GONE = "This reset link has expired or was already used. Ask for a new one on the sign-in page.";

const usernameOf = (authEmail: string) =>
  authEmail.toLowerCase().endsWith(`@${DOMAIN}`) ? authEmail.slice(0, -DOMAIN.length - 1).toLowerCase() : authEmail;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "Use POST." });
  const e = env();
  if (!e) return reply(500, { error: "The server isn't set up for password resets." });
  const body = await readBody(req);
  if (!body) return reply(400, { error: "The request wasn't readable." });
  const admin = serviceClient(e);
  const now = new Date().toISOString();

  if (body.action === "forgot") {
    const login = String(body.login ?? "").trim().toLowerCase();
    if (!login || login.length > 200) return reply(400, { error: "Enter your username or email." });
    if (!mailReady()) return reply(503, { error: "Email isn't set up yet. Ask an Admin to set a new password." });

    // Per network, before looking anything up.
    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
    if (ip) {
      const since = new Date(Date.now() - 15 * 60_000).toISOString();
      const { count } = await admin.from("password_reset_requests").select("id", { count: "exact", head: true })
        .eq("ip", ip).gt("requested_at", since);
      if ((count ?? 0) >= PER_NETWORK_PER_15_MIN) return reply(429, { error: "Too many requests. Try again in 15 minutes." });
      await admin.from("password_reset_requests").insert({ ip });
    }

    const byEmail = login.includes("@");
    const { data: account } = await admin.from("profiles").select("id, email, active, contact_email")
      .eq(byEmail ? "contact_email" : "email", byEmail ? login : `${login}@${DOMAIN}`).maybeSingle();
    // Same answer either way from here on.
    if (account?.active && account.contact_email) {
      const since = new Date(Date.now() - 3600_000).toISOString();
      const { count } = await admin.from("password_reset_tokens").select("id", { count: "exact", head: true })
        .eq("user_id", account.id).gt("created_at", since);
      if ((count ?? 0) < PER_ACCOUNT_PER_HOUR) {
        // Only the newest link works.
        await admin.from("password_reset_tokens").update({ used_at: now }).eq("user_id", account.id).is("used_at", null);
        const token = await newToken();
        const { error } = await admin.from("password_reset_tokens").insert({
          user_id: account.id, email: account.contact_email, token_hash: token.hash, expires_at: expiresIn(RESET_TTL_MS),
        });
        if (!error) {
          try {
            await sendMail({
              to: account.contact_email,
              ...resetPasswordEmail(appUrl(`/reset-password?token=${encodeURIComponent(token.raw)}`), usernameOf(account.email)),
            });
          } catch (caught) {
            console.error("[account-email] reset email failed:", caught);
          }
        }
      }
    }
    return reply(200, { ok: true });
  }

  const token = String(body.token ?? "");
  if (!token) return reply(410, { error: GONE });
  const hash = await hashToken(token);

  if (body.action === "check") {
    const { data: t, error } = await admin.from("password_reset_tokens").select("user_id, profiles!inner(email, active)")
      .eq("token_hash", hash).is("used_at", null).gt("expires_at", now).maybeSingle();
    if (error) return reply(500, { error: "Couldn't check this link. Try again in a moment." });
    const p = (t as unknown as { profiles: { email: string; active: boolean } } | null)?.profiles;
    if (!t || !p?.active) return reply(410, { error: GONE });
    return reply(200, { username: usernameOf(p.email) });
  }

  if (body.action !== "reset") return reply(400, { error: "Unknown action." });
  const password = String(body.password ?? "");
  // Check the password before using up the link, so a refused one doesn't cost it.
  const { data: peek } = await admin.from("password_reset_tokens").select("user_id, profiles!inner(email, active)")
    .eq("token_hash", hash).is("used_at", null).gt("expires_at", now).maybeSingle();
  const profile = (peek as unknown as { profiles: { email: string; active: boolean } } | null)?.profiles;
  if (!peek || !profile?.active) return reply(410, { error: GONE });
  const username = usernameOf(profile.email);
  if (password.length < 8) return reply(400, { error: "Use a password of at least 8 characters." });
  if (password.toLowerCase().includes(username)) return reply(400, { error: "The password can't contain your username." });

  // Use it up: works once even if submitted twice at the same moment.
  const { data: used } = await admin.from("password_reset_tokens").update({ used_at: now })
    .eq("token_hash", hash).is("used_at", null).gt("expires_at", now).select("user_id").maybeSingle();
  if (!used) return reply(410, { error: GONE });

  const { error: updateError } = await admin.auth.admin.updateUserById(used.user_id, { password });
  if (updateError) {
    // Give the link back so they can try another password.
    await admin.from("password_reset_tokens").update({ used_at: null }).eq("token_hash", hash);
    const weak = /weak|short|at least/i.test(updateError.message);
    return reply(400, { error: weak ? "That password is too weak. Use at least 8 characters." : "Couldn't set the password. Try again." });
  }
  const { error: endError } = await admin.rpc("end_user_sessions", { p_user_id: used.user_id });
  if (endError) console.error("[account-email] end_user_sessions failed:", endError);
  const { error: logError } = await admin.rpc("record_email_password_reset", { p_user_id: used.user_id });
  if (logError) console.error("[account-email] record failed:", logError);
  return reply(200, { username });
});
