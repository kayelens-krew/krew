import { formatDateTime, relativeTime } from "@/lib/time";

/** "3m ago" on screen; the exact date and time on paper, where relative times go stale. */
export function When({ iso }: { iso: string }) {
  return (
    <time dateTime={iso} title={formatDateTime(iso)}>
      <span className="k-screen-only">{relativeTime(new Date(iso))}</span>
      <span className="k-print-only">{formatDateTime(iso)}</span>
    </time>
  );
}
