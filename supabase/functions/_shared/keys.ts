// The project's API keys for Edge Functions. Prefers the new keys (publishable
// `sb_publishable_…` and secret `sb_secret_…`), which Supabase provides as JSON maps in
// SUPABASE_PUBLISHABLE_KEYS / SUPABASE_SECRET_KEYS. Falls back to the legacy JWT keys
// (SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY) where the new ones aren't provided,
// such as an older local CLI. Once the new keys are in use, the legacy ones can be
// turned off in the dashboard without breaking these functions.

function fromMap(name: string): string | undefined {
  const raw = Deno.env.get(name);
  if (!raw) return undefined;
  try {
    const map = JSON.parse(raw) as Record<string, string>;
    return map.default ?? Object.values(map)[0];
  } catch {
    return undefined;
  }
}

export function projectKeys() {
  const url = Deno.env.get("SUPABASE_URL");
  const publishable = fromMap("SUPABASE_PUBLISHABLE_KEYS") ?? Deno.env.get("SUPABASE_ANON_KEY");
  const secret = fromMap("SUPABASE_SECRET_KEYS") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  return url && publishable && secret ? { url, anonKey: publishable, serviceKey: secret } : null;
}

/** "new" or "legacy": which kind of secret key the functions use (sent as X-Krew-Keys; never the key). */
export const keyKind = () => (fromMap("SUPABASE_SECRET_KEYS") ? "new" : "legacy");
