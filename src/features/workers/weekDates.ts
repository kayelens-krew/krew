/** Pure helpers for the week plan: no network, so tests can use them too. */

/** A worker's plan for one day (migration 0020). No row means nobody has said. */
export type DayStatus = "free" | "busy" | "leave";

export const dayStatusLabel: Record<DayStatus, string> = { free: "Free", busy: "Busy", leave: "On leave" };

/** One tap moves to the next: not set → Free → Busy → On leave → not set. */
export function nextStatus(s: DayStatus | undefined): DayStatus | null {
  if (!s) return "free";
  if (s === "free") return "busy";
  if (s === "busy") return "leave";
  return null;
}

/** YYYY-MM-DD plus n days, in plain calendar terms (no time zone shifts). */
export function addDays(ymd: string, n: number) {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** The Monday on or before a date. */
export function mondayOf(ymd: string) {
  const [y, m, d] = ymd.split("-").map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  return addDays(ymd, -((weekday + 6) % 7));
}

export const weekDays = (monday: string) => Array.from({ length: 7 }, (_, i) => addDays(monday, i));

/** "Mon", "Tue"… and "Nov 24" for a day, read in UTC so the label matches the date. */
export function dayLabels(ymd: string) {
  const d = new Date(`${ymd}T00:00:00Z`);
  return {
    weekday: d.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }),
    date: d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
  };
}
