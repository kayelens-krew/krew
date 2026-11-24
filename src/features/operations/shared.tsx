import { useState, type FormEvent } from "react";
import {
  Briefcase, CircleCheck, CircleX, Clock, Dot, FileText, Flag, HardHat, ListChecks, Phone, Settings, ShieldAlert, ShieldCheck, Tags,
  ThumbsUp, UserPlus, UserRound,
  type LucideIcon,
} from "lucide-react";
import { ConfirmDialog, InfoDialog } from "@/components/kova/Dialogs";
import { Notice } from "@/components/kova/Notice";
import { When } from "@/components/kova/When";
import { friendlyError } from "@/lib/errors";
import { nextActions, reviewAssignment, transitionAssignment, type AssignmentRow, type EventLite } from "./api";

/** An icon and colour per kind of event, so a list of changes reads at a glance. */
function eventLook(action: string): [LucideIcon, string] {
  if (action.startsWith("staffing.")) return [UserPlus, "error"];
  switch (action) {
    case "assignment.proposed": return [Clock, "warning"];
    case "assignment.confirmed": return [ThumbsUp, "info"];
    case "assignment.deployed": return [HardHat, "success"];
    case "assignment.completed": return [Flag, "neutral"];
    case "assignment.cancelled": case "assignment.dismissed": return [CircleX, "error"];
    case "application.approved": return [CircleCheck, "success"];
    case "application.rejected": return [CircleX, "error"];
  }
  if (action.startsWith("application.")) return [FileText, "info"];
  if (action.startsWith("project.")) return [Briefcase, "info"];
  if (action.startsWith("worker.")) return [UserRound, "info"];
  if (action === "user.access_requested") return [ShieldAlert, "warning"];
  if (action.startsWith("user.")) return [ShieldCheck, "neutral"];
  if (action.startsWith("skill.")) return [Tags, "neutral"];
  if (action.startsWith("setting.")) return [Settings, "neutral"];
  if (action.startsWith("shortlist.")) return [ListChecks, "info"];
  if (action.startsWith("contact.")) return [Phone, "info"];
  return [Dot, "neutral"];
}

export function ActivityList({ events, empty = "No recorded activity yet." }: { events: EventLite[]; empty?: string }) {
  if (events.length === 0) return <p className="k-helper" style={{ margin: 0 }}>{empty}</p>;
  return (
    <ul className="k-activity">
      {events.map((e) => {
        const [Icon, tone] = eventLook(e.action ?? "");
        return (
          <li key={e.id} className="k-event">
            <span className={`k-event-icon tone-${tone}`} aria-hidden="true"><Icon size={15} /></span>
            <span>
              {e.summary}{e.actor_name ? ` · ${e.actor_name}` : ""}
              {typeof e.details?.reason === "string" && <span className="k-cell-sub">Reason: {e.details.reason}</span>}
              <When iso={e.occurred_at} />
            </span>
          </li>
        );
      })}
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
  // After the job ends, ask whether they'd hire the worker again.
  const [review, setReview] = useState<{ a: AssignmentRow; suggest: "yes" | "no" | null; done: string } | null>(null);
  const actions = nextActions[a.status];
  if (actions.length === 0 && !review) return null;

  const run = async (label: string, to: AssignmentRow["status"]) => {
    setBusy(label);
    try {
      await transitionAssignment(a.id, to);
      const message = `${a.worker_name}: ${label.replace(/^Mark /, "").toLowerCase()}.`;
      if (to === "completed") setReview({ a, suggest: null, done: message });
      else await onDone(message);
    } catch (e) {
      onError(`${a.worker_name}: ${friendlyError(e)}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    // The next step is the one main button; cancelling or dismissing sits below it, quieter.
    <div className="k-next-step">
      {actions.filter((act) => !act.destructive).map((act) => (
        <button key={act.label} type="button" disabled={busy !== null} className="k-btn k-btn-primary"
          onClick={() => void run(act.label, act.to)}>
          {busy === act.label ? "Saving…" : act.label}
        </button>
      ))}
      {actions.some((act) => act.destructive) && (
        <span className="k-next-step-more">
          {actions.filter((act) => act.destructive).map((act) => (
            <button key={act.label} type="button" disabled={busy !== null} className="k-btn-text-danger" onClick={() => setConfirm(act)}>
              {act.label}
            </button>
          ))}
        </span>
      )}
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
          const message = `${a.worker_name}: ${confirm.dismiss ? "dismissed" : "cancelled"}. The worker is free for other work.`;
          if (confirm.dismiss) setReview({ a, suggest: "no", done: message });
          else await onDone(message);
        }}
      >
        The assignment stays in the history. The worker’s own availability setting isn’t changed.
      </ConfirmDialog>
      <RehireDialog assignment={review?.a ?? null} suggest={review?.suggest ?? null}
        onClose={async (saved) => {
          const done = review?.done ?? "";
          setReview(null);
          await onDone(saved ? `${done} ${saved}` : done);
        }} />
    </div>
  );
}

/**
 * "Would you hire them again?" for a job that has ended. onClose gets a sentence for the
 * notice when something was saved, or null when they skipped.
 */
export function RehireDialog({ assignment: a, suggest = null, onClose }: {
  assignment: AssignmentRow | null; suggest?: "yes" | "no" | null; onClose: (saved: string | null) => void | Promise<void>;
}) {
  const [choice, setChoice] = useState<"yes" | "no" | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forId, setForId] = useState<string | null>(null);
  // Start from what's saved (editing) or the suggestion (just dismissed), once per assignment.
  if (a && forId !== a.id) {
    setForId(a.id);
    setChoice(a.rehire ?? suggest);
    setNote(a.rehire_note ?? "");
    setError(null);
  }
  if (!a && forId !== null) setForId(null);

  const close = (saved: string | null) => { if (!busy) void onClose(saved); };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!a || !choice || busy) return;
    setBusy(true);
    setError(null);
    try {
      await reviewAssignment(a.id, choice, note);
      setBusy(false);
      await onClose(choice === "yes" ? `Noted you’d hire ${a.worker_name} again.` : `Noted you wouldn’t hire ${a.worker_name} again.`);
    } catch (err) {
      setError(friendlyError(err));
      setBusy(false);
    }
  };
  const clear = async () => {
    if (!a || busy) return;
    setBusy(true);
    try {
      await reviewAssignment(a.id, null);
      setBusy(false);
      await onClose(`Removed the rehire note for ${a.worker_name}.`);
    } catch (err) {
      setError(friendlyError(err));
      setBusy(false);
    }
  };

  return (
    <InfoDialog open={Boolean(a)} onOpenChange={(o) => { if (!o) close(null); }}
      title={a ? `Would you hire ${a.worker_name} again?` : ""}
      description={a ? `For their work at ${a.project_name} as ${a.skill_label}. People picking a team later see this in Find workers and on the worker’s profile.` : undefined}>
      <form className="k-stack" onSubmit={(e) => void submit(e)} noValidate>
        {error && <Notice tone="error">{error}</Notice>}
        <fieldset className="k-field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="k-label">Hire again?</legend>
          <div className="k-toolbar-row">
            <label className="k-check"><input type="radio" name="rehire" checked={choice === "yes"} onChange={() => setChoice("yes")} />Yes, would hire again</label>
            <label className="k-check"><input type="radio" name="rehire" checked={choice === "no"} onChange={() => setChoice("no")} />No</label>
          </div>
        </fieldset>
        <div className="k-field">
          <label className="k-label" htmlFor="rehire-note">Note (optional)</label>
          <textarea id="rehire-note" className="k-textarea" rows={3} maxLength={500} value={note}
            placeholder={choice === "no" ? "e.g. often late; left the site early" : "e.g. careful work, good with the team"}
            onChange={(e) => setNote(e.target.value)} />
          <p className="k-helper" style={{ margin: 0 }}>Keep it factual: everyone with access to KREW can read it.</p>
        </div>
        <div className="k-form-actions" style={{ marginTop: 0 }}>
          {a?.rehire && <button type="button" className="k-btn k-btn-danger-outline" disabled={busy} onClick={() => void clear()}>Remove note</button>}
          <button type="button" className="k-btn k-btn-outline" disabled={busy} onClick={() => close(null)}>{a?.rehire ? "Cancel" : "Skip for now"}</button>
          <button type="submit" className="k-btn k-btn-primary" disabled={!choice || busy}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </InfoDialog>
  );
}
