import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

export function env() {
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  return url && anonKey && serviceKey ? { url, anonKey, serviceKey } : null;
}

export const serviceClient = (e: NonNullable<ReturnType<typeof env>>) => createClient(e.url, e.serviceKey, noSession);

export async function readBody(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await req.json();
    return body && typeof body === "object" ? body as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

/**
 * The caller when they're an active Admin, or the reply to send instead. The auth
 * server checks the token; the profile says whether they're an active Admin.
 */
export async function requireAdmin(req: Request, e: NonNullable<ReturnType<typeof env>>):
  Promise<{ id: string; name: string; caller: SupabaseClient } | Response> {
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return reply(401, { error: "Sign in again to continue." });
  const caller = createClient(e.url, e.anonKey, { ...noSession, global: { headers: { Authorization: authHeader } } });
  const { data: who, error } = await caller.auth.getUser(authHeader.slice(7));
  if (error || !who.user) return reply(401, { error: "Sign in again to continue." });
  const { data: me } = await caller.from("profiles").select("display_name, role, active").eq("id", who.user.id).maybeSingle();
  if (!me || me.role !== "admin" || !me.active) return reply(403, { error: "Only an Admin can invite people." });
  return { id: who.user.id, name: me.display_name || "An Admin", caller };
}
