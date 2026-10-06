/** Turns Supabase/PostgREST/network errors into plain messages that say what to do next. */
export function friendlyError(err: unknown): string {
  const e = err as { code?: string; message?: string; status?: number } | null;
  const msg = e?.message ?? "";
  if (/failed to fetch|networkerror|load failed/i.test(msg)) {
    return "You're offline or the server can't be reached. Check your connection and try again.";
  }
  if (e?.code === "PGRST301" || /jwt expired|invalid jwt|refresh token/i.test(msg)) {
    return "Your session has expired. Sign in again to continue.";
  }
  if (e?.code === "PT409") return msg || "Someone else changed this record. Reload to see the latest details.";
  if (e?.code === "42501") {
    // Our database functions raise readable 42501 messages; raw privilege errors don't.
    return /permission denied|row-level security/i.test(msg)
      ? "You don't have permission to do this."
      : msg;
  }
  if (e?.code === "23505") return "This record already exists. Reload and check before trying again.";
  if (e?.code === "53400" || /quota|rate limit|too many requests/i.test(msg) || e?.status === 429) {
    return "The service is busy or a free-tier limit was reached. Wait a moment and try again.";
  }
  if (e?.code === "22023" || e?.code === "P0002" || e?.code === "P0001") return msg;
  return "Something went wrong. Try again, and if it keeps happening, tell an Admin.";
}

/** Throw-on-error helper for Supabase responses. */
export function must<T>(res: { data: T | null; error: unknown }): T {
  if (res.error) throw res.error;
  return res.data as T;
}
