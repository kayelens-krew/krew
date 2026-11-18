import { useState } from "react";
import { Link } from "react-router-dom";
import { ClipboardList, PhoneCall } from "lucide-react";
import { Panel } from "@/components/kova/Panel";
import { Notice } from "@/components/kova/Notice";
import { StatusPill } from "@/components/kova/StatusPill";
import { When } from "@/components/kova/When";
import { useScreenData } from "@/hooks/useScreenData";
import { useRole } from "@/lib/auth";
import { can } from "@/lib/roles";
import { formatDay, manilaDate, onSiteDays } from "@/lib/time";
import { ACTIVE, assignmentStatusLabel, canReview, contactOutcomeLabel, recordContact, workerAssignments, type AssignmentRow } from "@/features/operations/api";
import { ContactDialog } from "@/features/operations/ShortlistView";
import { useProjectRights } from "@/features/operations/rights";
import { RehireDialog } from "@/features/operations/shared";
import { RehireBadge } from "./RehireBadge";

/** Current assignment, work history and contact log on the worker profile. */
export function WorkerAssignmentsPanel({ worker }: { worker: { id: string; full_name: string; phone: string | null; email: string | null } }) {
  const role = useRole();
  const [contactOpen, setContactOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [historyNotice, setHistoryNotice] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState<AssignmentRow | null>(null);
  const rights = useProjectRights();
  const { data, error, reload } = useScreenData(() => workerAssignments(worker.id), [worker.id]);
  if (!data) return error ? <Notice tone="error">{error}</Notice> : null;
  const current = data.assignments.find((a) => ACTIVE.includes(a.status));

  return (
    <>
      <Panel icon={ClipboardList} title="Work history" count={data.assignments.length}>
        <div className="k-stack">
          {historyNotice && <Notice tone="success" onDismiss={() => setHistoryNotice(null)}>{historyNotice}</Notice>}
          {current
            ? <Notice tone="info">Currently {assignmentStatusLabel[current.status].toLowerCase()} for <Link to={`/projects/${current.project_id}`}>{current.project_name}</Link> as {current.skill_label} from {formatDay(current.start_date)}. They can’t be assigned elsewhere until this ends.</Notice>
            : <p className="k-helper" style={{ margin: 0 }}>Not currently assigned.</p>}
          {data.assignments.length > 0 && (
            <ul className="k-activity">
              {data.assignments.map((a) => {
                const where = [a.site_city, a.site_province].filter(Boolean).join(", ");
                const endedAt = a.completed_at ?? a.cancelled_at;
                const ended = endedAt ? manilaDate(new Date(endedAt)) : a.end_date;
                const days = onSiteDays(a);
                const span = `${formatDay(a.start_date)}${ended ? ` – ${formatDay(ended)}` : endedAt === null && ACTIVE.includes(a.status) ? " – now" : ""}`;
                return (
                  <li key={a.id}>
                    <Link to={`/projects/${a.project_id}`}>{a.project_name}</Link> · {a.skill_label}{" "}
                    <StatusPill status={a.dismissed ? "Dismissed" : assignmentStatusLabel[a.status]} />
                    <span className="k-cell-sub">
                      {[where, span, days != null && `${days} ${days === 1 ? "day" : "days"} on site${a.status === "deployed" ? " so far" : ""}`]
                        .filter(Boolean).join(" · ")}
                    </span>
                    {a.cancel_reason && <span className="k-cell-sub">{a.cancel_reason}</span>}
                    {a.rehire && (
                      <span className="k-cell-sub">
                        <RehireBadge rehire={a.rehire} />
                        {a.rehire_note ? ` “${a.rehire_note}”` : ""}
                        {a.reviewed_by_name ? ` · ${a.reviewed_by_name}` : ""}
                      </span>
                    )}
                    {canReview(a) && rights.canDeploy(a.project_id) && (
                      <button type="button" className="k-btn k-btn-outline k-print-hide" style={{ marginTop: 6 }}
                        aria-label={`${a.rehire ? "Change" : "Add"} rehire note for ${a.project_name}`} onClick={() => setReviewing(a)}>
                        {a.rehire ? "Change rehire note" : "Would you hire again?"}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Panel>
      <Panel icon={PhoneCall} title="Contact log" count={data.contacts.length}
        tools={can.manageAssignments(role) && <button type="button" className="k-btn k-btn-outline k-print-hide" onClick={() => setContactOpen(true)}>Record contact</button>}>
        <div className="k-stack">
          {notice && <Notice tone="success" onDismiss={() => setNotice(null)}>{notice}</Notice>}
          {data.contacts.length === 0
            ? <p className="k-helper" style={{ margin: 0 }}>No contact recorded yet.</p>
            : (
              <ul className="k-activity">
                {data.contacts.map((c) => (
                  <li key={c.id}>{contactOutcomeLabel[c.outcome]}{c.notes ? ` — ${c.notes}` : ""}<When iso={c.contacted_at} /></li>
                ))}
              </ul>
            )}
        </div>
      </Panel>
      <RehireDialog assignment={reviewing} onClose={async (saved) => {
        setReviewing(null);
        if (saved) { setHistoryNotice(saved); await reload(); }
      }} />
      <ContactDialog worker={contactOpen ? worker : null} onClose={() => setContactOpen(false)} onSave={async (outcome, notes) => {
        await recordContact({ worker_id: worker.id, outcome, notes });
        setNotice("Contact recorded.");
        await reload();
      }} />
    </>
  );
}
