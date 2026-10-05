import { useEffect, useState } from "react";
import { DEFAULT_FRESH_DAYS } from "@/lib/availability";
import { supabase } from "@/lib/supabase";

// Shared across screens; refreshed when an Admin changes it in this tab.
let cached: number | null = null;
const listeners = new Set<(n: number) => void>();

async function fetchFreshDays() {
  if (!supabase) return DEFAULT_FRESH_DAYS;
  const { data } = await supabase.from("app_settings").select("value").eq("key", "availability_fresh_days").maybeSingle();
  const n = typeof data?.value === "number" ? data.value : DEFAULT_FRESH_DAYS;
  cached = n;
  listeners.forEach((l) => l(n));
  return n;
}

/** Availability freshness window in days (Admin setting; proposed default 7). */
export function useFreshDays() {
  const [days, setDays] = useState(cached ?? DEFAULT_FRESH_DAYS);
  useEffect(() => {
    listeners.add(setDays);
    if (cached == null) void fetchFreshDays();
    return () => { listeners.delete(setDays); };
  }, []);
  return days;
}

export async function setFreshDays(days: number) {
  if (!supabase) throw new Error("Supabase is not configured");
  const { error } = await supabase.from("app_settings").update({ value: days }).eq("key", "availability_fresh_days");
  if (error) throw error;
  await fetchFreshDays();
}
