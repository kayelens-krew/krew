// Creates a sign-in account from the User access screen. Only an active Admin may call it.
// The secret key stays here on the server; the role and access are then set through the
// caller's own session (set_user_role / set_user_active), so the same rules apply and the
// history records the Admin who did it.
import { createClient } from "npm:@supabase/supabase-js@2";

const DOMAIN = "accounts.kayelens.internal"; // same as src/lib/accounts.ts
const USERNAME = /^[a-z0-9._-]{2,40}$/;
const ROLES = ["admin", "contributor", "viewer", "owner", "deployer"];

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
  if (!url || !anonKey || !serviceKey) return reply(500, { error: "The server isn't set up to create accounts." });

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return reply(401, { error: "Sign in again to continue." });
  const asCaller = createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Who is asking? The auth server validates the token; the profile says if they're an active Admin.
  const { data: who, error: whoError } = await asCaller.auth.getUser(authHeader.slice(7));
  if (whoError || !who.user) return reply(401, { error: "Sign in again to continue." });
  const { data: access } = await asCaller.rpc("my_access");
  const me = Array.isArray(access) ? access[0] : access;
  if (!me || me.role !== "admin" || !me.active) return reply(403, { error: "Only an Admin can add accounts." });

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return reply(400, { error: "The request wasn't readable." }); }
  const username = String(body.username ?? "").trim().toLowerCase();
  const name = String(body.name ?? "").trim().replace(/\s+/g, " ");
  const password = String(body.password ?? "");
  const role = String(body.role ?? "");

  if (!USERNAME.test(username)) return reply(400, { error: "Usernames use 2–40 lowercase letters, numbers, dots, underscores or hyphens." });
  if (!name || name.length > 120) return reply(400, { error: "Enter a name of up to 120 characters." });
  if (password.length < 8) return reply(400, { error: "Use a password of at least 8 characters." });
  if (password.toLowerCase().includes(username)) return reply(400, { error: "The password can't contain the username." });
  if (!ROLES.includes(role)) return reply(400, { error: "Choose Admin, Contributor, Project owner, Deployer or Viewer." });

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: `${username}@${DOMAIN}`, password, email_confirm: true, user_metadata: { display_name: name },
  });
  if (createError || !created.user) {
    const taken = /already.*(registered|exists)|duplicate/i.test(createError?.message ?? "");
    return reply(taken ? 409 : 400, { error: taken ? `The username ${username} is already taken.` : `Couldn’t create the account: ${createError?.message ?? "unknown error"}` });
  }
  const id = created.user.id;

  // As the Admin: same checks and history as changing access on the User access screen.
  const steps = [
    () => asCaller.rpc("set_user_role", { p_user_id: id, p_role: role }),
    () => asCaller.rpc("set_user_active", { p_user_id: id, p_active: true }),
  ];
  for (const step of steps) {
    const { error } = await step();
    if (error) {
      await admin.auth.admin.deleteUser(id).catch(() => undefined);
      return reply(400, { error: `Couldn’t give the new account access: ${error.message}` });
    }
  }
  return reply(200, { id, username });
});
