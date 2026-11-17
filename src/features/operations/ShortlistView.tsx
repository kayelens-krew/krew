import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ListChecks, PhoneCall } from "lucide-react";
import { PageHeader } from "@/components/kova/PageHeader";
import { Panel } from "@/components/kova/Panel";
import { Notice } from "@/components/kova/Notice";
import { StatusPill } from "@/components/kova/StatusPill";
import { EmptyState } from "@/components/kova/EmptyState";
import { InfoDialog } from "@/components/kova/Dialogs";
import { useScreenData } from "@/hooks/useScreenData";
import { useFreshDays } from "@/hooks/useSettings";
import { availabilityView } from "@/lib/availability";
import { friendlyError } from "@/lib/errors";
import { formatDay, relativeTime } from "@/lib/time";
import { SkillBadges } from "@/features/workers/SkillBadges";
import { placeText } from "@/features/workers/api";
import { useWorkerPhotos } from "@/features/workers/photos";
import { WorkerAvatar } from "@/components/kova/WorkerAvatar";
import {
  assignmentStatusLabel, contactOutcomeLabel, createAssignment, getShortlist, recordContact, removeFromShortlist,
  type ContactOutcome, type ShortlistWorker,
} from "./api";
import { useProjectRights } from "./rights";

export function ShortlistPage() {
  const { id = "" } = useParams();
  return (
    <div className="worker-matching">
      <PageHeader eyebrow="Find workers" title="Shortlist" description="Record each call and propose the workers who agree." back />
      <ShortlistView id={id} />
    </div>
  );
}

/** Saved candidates with manual contact outcomes. Shortlisting never reserves anyone. */
export function ShortlistView({ id }: { id: string }) {
  const rights = useProjectRights();
  const freshDays = useFreshDays();
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [contactFor, setContactFor] = useState<ShortlistWorker | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const { data, error, loading, reload } = useScreenData(() => getShortlist(id), [id]);
  const photos = useWorkerPhotos(data?.items.map((i) => i.worker_id) ?? []);

  if (!data && loading) return <p className="k-helper" role="status">Loading…</p>;
  if (!data) return <Notice tone="error">{error}</Notice>;
  const s = data.shortlist;
  if (!s) return <EmptyState icon={ListChecks} title="Shortlist not found">It doesn’t exist or you don’t have access to it.</EmptyState>;

  const canAct = rights.canDeploy(s.project_id);
  const latest = (workerId: string) => data.contacts.find((c) => c.worker_id === workerId);
  const done = async (m: string) => { setNotice(m); setActionError(null); await reload(); };

  return (
    <div className="k-stack">
      {notice && <Notice tone="success" onDismiss={() => setNotice(null)}>{notice}</Notice>}
      {actionError && <Notice tone="error">{actionError}</Notice>}
      {error && <Notice tone="error">{`Couldn’t refresh. Showing older data. ${error}`}</Notice>}
      <Panel icon={ListChecks} title={s.name} count={data.items.length} padded={false}
        footer={<>
          Shortlisting doesn’t reserve anyone — a worker is reserved only when you propose them.
          {s.project_id && <> · <Link to={`/projects/${s.project_id}`}>Open the project</Link></>}
        </>}>
        {data.items.length === 0 ? (
          <EmptyState icon={ListChecks} title="No one shortlisted yet">Add workers from the Find workers results.</EmptyState>
        ) : (
          <div className="k-table-wrap">
            <table className="k-table">
              <thead><tr><th scope="col">Worker</th><th scope="col">Skills</th><th scope="col">Availability</th><th scope="col">Last contact</th>{canAct && <th scope="col"><span className="sr-only">Actions</span></th>}</tr></thead>
              <tbody>
                {data.items.map((item) => {
                  const w = data.workers.find((x) => x.id === item.worker_id);
                  if (!w) return null;
                  const av = availabilityView(w, freshDays);
                  const c = latest(w.id);
                  return (
                    <tr key={item.id}>
                      <td data-label="Worker"><span className="k-person"><WorkerAvatar name={w.full_name} url={photos[w.id]} /><span><Link className="k-row-link" to={`/workers/${w.id}`}>{w.full_name}</Link><span className="k-cell-sub">{w.phone ?? w.email ?? "No contact details"} · {placeText(w)}</span></span></span></td>
                      <td data-label="Skills"><SkillBadges skills={w.skills} highlight={s.skill_ids} /></td>
                      <td data-label="Availability">
                        <span>
                          {w.active_assignment
                            ? <StatusPill status={`${assignmentStatusLabel[w.active_assignment.status]} elsewhere`} tone="neutral" />
                            : <StatusPill status={av.label} tone={av.tone} />}
                          <span className="k-cell-sub">{w.active_assignment ? w.active_assignment.project_name : av.detail}</span>
                        </span>
                      </td>
                      <td data-label="Last contact">
                        {c ? <span>{contactOutcomeLabel[c.outcome]}<span className="k-cell-sub">{relativeTime(new Date(c.contacted_at))}{c.notes ? ` · ${c.notes}` : ""}</span></span> : "Not contacted"}
                      </td>
                      {canAct && (
                        <td data-label="Actions">
                          <div className="k-toolbar-row">
                            <button type="button" className="k-btn k-btn-outline" onClick={() => setContactFor(w)}><PhoneCall size={16} aria-hidden="true" />Record contact</button>
                            {s.project_id && !w.active_assignment && s.skill_ids[0] && (
                              <button type="button" className="k-btn k-btn-primary" disabled={busy === w.id} onClick={async () => {
                                setBusy(w.id);
                                try {
                                  await createAssignment(w.id, s.project_id!, s.skill_ids[0], s.start_date ?? new Date().toISOString().slice(0, 10));
                                  await done(`${w.full_name} proposed. They’re now reserved for this project.`);
                                } catch (e) { setActionError(`${w.full_name}: ${friendlyError(e)}`); await reload(); }
                                finally { setBusy(null); }
                              }}>{busy === w.id ? "Proposing…" : "Propose"}</button>
                            )}
                            <button type="button" className="k-btn k-btn-ghost" onClick={async () => {
                              try { await removeFromShortlist(item.id); await done(`${w.full_name} removed from the shortlist.`); }
                              catch (e) { setActionError(friendlyError(e)); }
                            }}>Remove</button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {s.start_date && <p className="k-helper" style={{ margin: 0 }}>Job starts {formatDay(s.start_date)}{s.headcount ? ` · ${s.headcount} needed` : ""}.</p>}
      <ContactDialog worker={contactFor} onClose={() => setContactFor(null)} onSave={async (outcome, notes) => {
        if (!contactFor) return;
        await recordContact({ worker_id: contactFor.id, shortlist_id: s.id, project_id: s.project_id, outcome, notes });
        await done(`Contact with ${contactFor.full_name} recorded.`);
      }} />
    </div>
  );
}

export function ContactDialog({ worker, onClose, onSave }: {
  worker: { full_name: string; phone: string | null; email: string | null } | null;
  onClose: () => void; onSave: (outcome: ContactOutcome, notes: string) => Promise<void>;
}) {
  const [outcome, setOutcome] = useState<ContactOutcome>("no_response");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => { if (!busy) { onClose(); setNotes(""); setOutcome("no_response"); setError(null); } };
  return (
    <InfoDialog open={Boolean(worker)} onOpenChange={(o) => !o && close()}
      title={worker ? `Contact with ${worker.full_name}` : ""}
      description={`Call or message them yourself${worker?.phone ? ` (${worker.phone})` : ""}, then record what happened. The app doesn’t send anything.`}
      footer={<>
        <button type="button" className="k-btn k-btn-outline" disabled={busy} onClick={close}>{notes ? "Back" : "Go back"}</button>
        <button type="button" className="k-btn k-btn-primary" disabled={busy} onClick={async () => {
          setBusy(true);
          setError(null);
          try { await onSave(outcome, notes); onClose(); setNotes(""); setOutcome("no_response"); }
          catch (e) { setError(friendlyError(e)); }
          finally { setBusy(false); }
        }}>{busy ? "Saving…" : "Save outcome"}</button>
      </>}>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="k-field">
        <label className="k-label" htmlFor="c-outcome">Outcome</label>
        <select id="c-outcome" className="k-select" value={outcome} onChange={(e) => setOutcome(e.target.value as ContactOutcome)}>
          {(Object.keys(contactOutcomeLabel) as ContactOutcome[]).map((o) => <option key={o} value={o}>{contactOutcomeLabel[o]}</option>)}
        </select>
      </div>
      {outcome === "availability_confirmed" && <p className="k-helper" style={{ margin: 0 }}>This also marks the worker Available and confirmed today.</p>}
      <div className="k-field">
        <label className="k-label" htmlFor="c-notes">Notes</label>
        <textarea id="c-notes" className="k-textarea" style={{ minHeight: 90 }} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
    </InfoDialog>
  );
}
