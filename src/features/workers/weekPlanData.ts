import { supabase } from "@/lib/supabase";
import { must } from "@/lib/errors";

import type { DayStatus } from "./weekDates";

export * from "./weekDates";

function db() {
  if (!supabase) throw new Error("Supabase is not configured");
  return supabase;
}

/** Plans for these workers between two days (inclusive), as worker id → day → status. */
export async function listPlans(workerIds: string[], from: string, to: string) {
  const out = new Map<string, Record<string, DayStatus>>();
  if (!workerIds.length) return out;
  const rows = must(await db().from("worker_days").select("worker_id, day, status")
    .in("worker_id", workerIds).gte("day", from).lte("day", to)) as { worker_id: string; day: string; status: DayStatus }[];
  for (const r of rows) out.set(r.worker_id, { ...out.get(r.worker_id), [r.day]: r.status });
  return out;
}

export async function setWorkerDay(workerId: string, day: string, status: DayStatus | null) {
  must(await db().rpc("set_worker_day", { p_worker_id: workerId, p_day: day, p_status: status }));
}

/** Copies one week onto another for every current worker, keeping days already set. */
export async function copyWeek(fromMonday: string, toMonday: string) {
  return must(await db().rpc("copy_worker_week", { p_from_monday: fromMonday, p_to_monday: toMonday })) as number;
}
