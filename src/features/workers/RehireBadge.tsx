import { useEffect, useState } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { rehireFor, type WorkerRehire } from "@/features/operations/api";
import { StatusPill } from "@/components/kova/StatusPill";

/** "Would rehire" / "Wouldn't rehire" (migration 0018). */
export function RehireBadge({ rehire }: { rehire: "yes" | "no" }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, verticalAlign: "middle" }}>
      {rehire === "yes" ? <ThumbsUp size={14} aria-hidden="true" /> : <ThumbsDown size={14} aria-hidden="true" />}
      <StatusPill status={rehire === "yes" ? "Would rehire" : "Wouldn’t rehire"} tone={rehire === "yes" ? "success" : "error"} />
    </span>
  );
}

/** One line for lists: the latest rehire answer, its note, and any earlier ones. */
export function RehireLine({ r }: { r: WorkerRehire | undefined }) {
  if (!r) return null;
  const earlier = r.latest === "yes" ? r.no_count : r.yes_count;
  const other = r.latest === "yes" ? "wouldn’t" : "would";
  return (
    <span className="k-cell-sub">
      <RehireBadge rehire={r.latest} />
      {` ${r.latest_project}`}
      {r.latest_note ? ` — “${r.latest_note}”` : ""}
      {earlier > 0 && ` · ${earlier} earlier ${earlier === 1 ? "job" : "jobs"}: ${other} rehire`}
    </span>
  );
}

/** Rehire records for the workers shown (empty while loading or on error). */
export function useRehire(ids: string[]) {
  const [map, setMap] = useState<Map<string, WorkerRehire>>(new Map());
  const key = [...ids].sort().join(",");
  useEffect(() => {
    let cancelled = false;
    rehireFor(key ? key.split(",") : [])
      .then((m) => { if (!cancelled) setMap(m); })
      .catch(() => { if (!cancelled) setMap(new Map()); });
    return () => { cancelled = true; };
  }, [key]);
  return map;
}
