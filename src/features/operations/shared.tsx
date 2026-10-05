import { useState } from "react";
import { ConfirmDialog } from "@/components/kova/Dialogs";
import { friendlyError } from "@/lib/errors";
import { formatDateTime, relativeTime } from "@/lib/time";
import { nextActions, transitionAssignment, type AssignmentRow, type EventLite } from "./api";

export function ActivityList({ events, empty = "No recorded activity yet." }: { events: EventLite[]; empty?: string }) {
  if (events.length === 0) return <p className="k-helper" style={{ margin: 0 }}>{empty}</p>;
  return (
    <ul className="k-activity">
      {events.map((e) => (
        <li key={e.id}>
          {e.summary}{e.actor_name ? ` · ${e.actor_name}` : ""}
          {typeof e.details?.reason === "string" && <span className="k-cell-sub">Reason: {e.details.reason}</span>}
          <time dateTime={e.occurred_at} title={formatDateTime(e.occurred_at)}>{relativeTime(new Date(e.occurred_at))}</time>
        </li>
      ))}
    </ul>
  );
}

/**
 * Only the valid next steps for an assignment. Non-destructive steps run directly;
 * cancelling or dismissing opens a confirmation that names the worker and needs a reason.
 */
export function AssignmentActions({ a, onDone, onError }: {
  a: AssignmentRow; onDone: (message: string) => void | Promise<void>; onError: (message: string) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<(typeof nextActions)["deployed"][number] | null>(null);
  const actions = nextActions[a.status];
  if (actions.length === 0) return null;

  const run = async (label: string, to: AssignmentRow["status"]) => {
    setBusy(label);
    try {
      await transitionAssignment(a.id, to);
      await onDone(`${a.worker_name}: ${label.replace(/^Mark /, "").toLowerCase()}.`);
    } catch (e) {
      onError(`${a.worker_name}: ${friendlyError(e)}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="k-toolbar-row">
      {actions.map((act) => (
        <button key={act.label} type="button" disabled={busy !== null}
          className={`k-btn ${act.destructive ? "k-btn-danger-outline" : "k-btn-outline"}`}
          onClick={() => (act.destructive ? setConfirm(act) : void run(act.label, act.to))}>
          {busy === act.label ? "Saving…" : act.label}
        </button>
      ))}
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm?.dismiss ? `Dismiss ${a.worker_name} from ${a.project_name}?` : `Cancel ${a.worker_name} at ${a.project_name}?`}
        cancelLabel="Keep assignment"
        confirmLabel={confirm?.label ?? ""}
        busyLabel="Saving…"
        danger
        reasonLabel="Reason (required)"
        onConfirm={async (reason) => {
          if (!confirm) return;
          await transitionAssignment(a.id, confirm.to, reason, Boolean(confirm.dismiss));
          await onDone(`${a.worker_name}: ${confirm.dismiss ? "dismissed" : "cancelled"}. The worker is free for other work.`);
        }}
      >
        The assignment stays in the history. The worker’s own availability setting isn’t changed.
      </ConfirmDialog>
    </div>
  );
}
