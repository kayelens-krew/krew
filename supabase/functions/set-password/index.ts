// Sets a new password for someone from the User access screen, since username accounts
// have no mailbox for a reset link. Only an active Admin may call it, never for their own
// account (they use Your profile). The secret key stays here on the server; the change is
// recorded through the caller's own session (record_password_reset).
import { createClient } from "npm:@supabase/supabase-js@2";

const DOMAIN = "accounts.kayelens.internal"; // same as src/lib/accounts.ts

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "Use POST." });

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return reply(500, { error: "The server isn't set up to change passwords." });

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return reply(401, { error: "Sign in again to continue." });
  const asCaller = createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: who, error: whoError } = await asCaller.auth.getUser(authHeader.slice(7));
  if (whoError || !who.user) return reply(401, { error: "Sign in again to continue." });
  const { data: access } = await asCaller.rpc("my_access");
  const me = Array.isArray(access) ? access[0] : access;
  if (!me || me.role !== "admin" || !me.active) return reply(403, { error: "Only an Admin can set passwords." });

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return reply(400, { error: "The request wasn't readable." }); }
  const userId = String(body.userId ?? "");
  const password = String(body.password ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return reply(400, { error: "Choose an account." });
  if (userId === who.user.id) return reply(400, { error: "Change your own password in Your profile." });
  if (password.length < 8) return reply(400, { error: "Use a password of at least 8 characters." });

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: target } = await admin.from("profiles").select("id, email").eq("id", userId).maybeSingle();
  if (!target) return reply(404, { error: "This account no longer exists." });
  const suffix = `@${DOMAIN}`;
  const username = target.email.toLowerCase().endsWith(suffix) ? target.email.slice(0, -suffix.length).toLowerCase() : "";
  if (username && password.toLowerCase().includes(username)) return reply(400, { error: "The password can't contain the username." });

  const { error: updateError } = await admin.auth.admin.updateUserById(userId, { password });
  if (updateError) {
    const weak = /weak|short|at least/i.test(updateError.message);
    return reply(400, { error: weak ? "That password is too weak. Use at least 8 characters." : `Couldn’t set the password: ${updateError.message}` });
  }
  // Sign them out everywhere: devices still using the old password lose access now (0016).
  const { error: endError } = await admin.rpc("end_user_sessions", { p_user_id: userId });
  if (endError) console.error("[set-password] end_user_sessions failed:", endError);
  // Record it as the Admin (also re-checks the Admin and the not-yourself rule).
  const { error: logError } = await asCaller.rpc("record_password_reset", { p_user_id: userId });
  return reply(200, { id: userId, recorded: !logError, signedOut: !endError });
});
