type Tone = "info" | "success" | "pending" | "active" | "error" | "neutral" | "warning";

/** Maps product statuses to the KOVA palette (docs/design.md → Status mapping). */
export const statusTone: Record<string, Tone> = {
  New: "pending",
  "Under review": "pending",
  "Needs confirmation": "pending",
  Proposed: "pending",
  Approved: "active",
  Available: "active",
  Confirmed: "active",
  Deployed: "active",
  Completed: "neutral",
  Cancelled: "neutral",
  Archived: "neutral",
  Inactive: "neutral",
  Unavailable: "warning",
  Rejected: "error",
  Dismissed: "error",
};

/** The five KOVA status colors. "pending" and "active" are older Krew names kept for callers. */
const toneClass: Record<Tone, string> = {
  info: "info",
  success: "success",
  active: "success",
  pending: "warning",
  warning: "warning",
  error: "error",
  neutral: "neutral",
};

export function StatusPill({ status, tone }: { status: string; tone?: Tone }) {
  const t = tone ?? statusTone[status] ?? "neutral";
  return <span className={`k-pill k-pill-${toneClass[t]}`}>{status}</span>;
}
