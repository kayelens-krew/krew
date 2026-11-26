import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Browser Supabase client. Uses only public configuration.
 * Authorization is enforced by Postgres RLS — never by this client.
 * Never place a service-role key in any VITE_ variable.
 */
/** Drops whitespace and byte-order marks (trim() covers U+FEFF) that shell pipes can add to env values. */
export const cleanEnv = (v: string | undefined) => v?.trim() || undefined;

const url = cleanEnv(import.meta.env.VITE_SUPABASE_URL as string | undefined);
const key = cleanEnv(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined);

/** True when the key is a secret/service-role key that must never reach a browser. */
export function isPrivilegedKey(k: string) {
  if (k.startsWith("sb_secret_")) return true;
  const parts = k.split(".");
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
    return payload?.role === "service_role";
  } catch {
    return false;
  }
}

if (key && isPrivilegedKey(key)) {
  throw new Error(
    "VITE_SUPABASE_PUBLISHABLE_KEY holds a secret/service-role key. Remove it and use the publishable key.",
  );
}

export const isSupabaseConfigured = Boolean(url && key && !url.includes("your-project-ref"));

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url!, key!, { auth: { persistSession: true, autoRefreshToken: true } })
  : null;

/**
 * The client, for data functions that can't work without it. Throws when
 * VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY aren't set; screens show
 * that through friendlyError like any other failed request.
 */
export function db(): SupabaseClient {
  if (!supabase) throw new Error("The app isn’t connected to its database.");
  return supabase;
}
