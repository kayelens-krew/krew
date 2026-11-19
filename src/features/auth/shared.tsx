import { Lockup } from "@/components/kova/Lockup";
import { supabase } from "@/lib/supabase";

/** Logo and name at the top of the signed-out pages. */
export const Brand = () => (
  <Lockup className="k-signin-brand" />
);

/** Calls a public Edge Function; its JSON error becomes the thrown message. */
export async function callPublic<T>(name: string, body: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error("The app isn’t connected to its database.");
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (!error) return data as T;
  const res = (error as { context?: Response }).context;
  let message = "";
  try { message = res ? ((await res.json()) as { error?: string }).error ?? "" : ""; } catch { /* not JSON */ }
  throw new Error(message || "Couldn’t reach KREW. Check your connection and try again.");
}
