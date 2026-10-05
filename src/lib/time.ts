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
