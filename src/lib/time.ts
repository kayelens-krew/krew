const TZ = "Asia/Manila";

/** "3:42 PM" in Manila time. */
export function formatClock(d: Date) {
  return new Intl.DateTimeFormat("en-PH", { hour: "numeric", minute: "2-digit", timeZone: TZ }).format(d);
}

/** "Oct 5, 2026" in Manila time. */
export function formatDate(d: Date) {
  return new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", year: "numeric", timeZone: TZ }).format(d);
}

/** "just now", "5m ago", "3h ago", "2d ago", then a date. */
export function relativeTime(d: Date, now = new Date()) {
  const s = Math.round((now.getTime() - d.getTime()) / 1000);
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.floor(h / 24);
  if (days < 7) return `${days}d ago`;
  return formatDate(d);
}

/** Notification badge text, capped at "9+". */
export function badgeCount(n: number) {
  return n > 9 ? "9+" : String(n);
}

/** Calendar date "YYYY-MM-DD" in Manila for an instant. */
export function manilaDate(d: Date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** Whole Manila calendar days from `from` to `to` (dates as YYYY-MM-DD). */
export function dayDiff(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** "today", "yesterday", "12 days ago" — by Manila calendar day. */
export function daysAgoText(iso: string, now = new Date()) {
  const n = dayDiff(manilaDate(new Date(iso)), manilaDate(now));
  if (n <= 0) return "today";
  if (n === 1) return "yesterday";
  return `${n} days ago`;
}

/** "Oct 15, 2026" for a calendar date column (no timezone shift). */
export function formatDay(ymd: string) {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(y, m - 1, d)));
}

/** "Oct 5, 2026, 3:42 PM" in Manila time. */
export function formatDateTime(iso: string) {
  return new Intl.DateTimeFormat("en-PH", {
    month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: TZ,
  }).format(new Date(iso));
}

/**
 * Days a worker was on site for an assignment: from the Manila day they were deployed to the
 * day it ended (or today, while still deployed), counting both days. Null if never deployed.
 */
export function onSiteDays(a: { deployed_at: string | null; completed_at: string | null; cancelled_at: string | null }, now = new Date()) {
  if (!a.deployed_at) return null;
  const end = a.completed_at ?? a.cancelled_at;
  return Math.max(1, dayDiff(manilaDate(new Date(a.deployed_at)), manilaDate(end ? new Date(end) : now)) + 1);
}
