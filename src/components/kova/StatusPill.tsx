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

export function StatusPill({ status, tone }: { status: string; tone?: Tone }) {
  const t = tone ?? statusTone[status] ?? "neutral";
  return <span className={`k-pill k-pill-${t}`}>{status}</span>;
}
