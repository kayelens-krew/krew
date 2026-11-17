import { useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { Archive, History, MapPin, Pencil, Printer, RotateCcw, UserRound, UserX } from "lucide-react";
import { PageHeader } from "@/components/kova/PageHeader";
import { Panel } from "@/components/kova/Panel";
import { Notice } from "@/components/kova/Notice";
import { StatusPill } from "@/components/kova/StatusPill";
import { EmptyState } from "@/components/kova/EmptyState";
import { When } from "@/components/kova/When";
import { ConfirmDialog } from "@/components/kova/Dialogs";
import { useScreenData } from "@/hooks/useScreenData";
import { useFreshDays } from "@/hooks/useSettings";
import { useExtras, useRole } from "@/lib/auth";
import { availabilityView } from "@/lib/availability";
import { can } from "@/lib/roles";
import { formatDate, formatDateTime, formatDay, manilaDate } from "@/lib/time";
import { archiveWorker, getWorker, placeText, restoreWorker } from "./api";
import { SkillBadges } from "./SkillBadges";
import { WorkerAssignmentsPanel } from "./WorkerAssignmentsPanel";
import { PastJobsPanel } from "./PastJobsPanel";
import { WorkerPhoto } from "./WorkerPhoto";

export function WorkerProfilePage() {
  const { id = "" } = useParams();
  const role = useRole();
  const extras = useExtras();
  const freshDays = useFreshDays();
  const location = useLocation();
  const [notice, setNotice] = useState<string | null>((location.state as { notice?: string } | null)?.notice ?? null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const { data, error, loading, reload } = useScreenData(() => getWorker(id), [id]);

  if (!data && loading) return <p className="k-helper" role="status">Loading…</p>;
  if (!data) {
    return (
      <Notice tone="error" action={<button type="button" className="k-btn k-btn-outline" onClick={() => void reload()}>Try again</button>}>
        {error}
      </Notice>
    );
  }
  const w = data.worker;
  if (!w) {
    return (
      <>
        <PageHeader eyebrow="Workers" title="Worker details" back="/workers" />
        <Panel title="Worker" padded={false}>
          <EmptyState icon={UserX} title="Worker not found" action={<Link className="k-btn k-btn-outline" to="/workers">Go to workers</Link>}>
            This worker doesn’t exist or you don’t have access to it.
          </EmptyState>
        </Panel>
      </>
    );
  }
  const a = availabilityView(w, freshDays);
  const editable = can.editWorkers(role, extras) && (!w.archived_at || role === "admin");

  return (
    <div className="worker-profile">
      <PageHeader
        eyebrow="Workers"
        title="Worker details"
        description="Review skills, availability and work history."
        back="/workers"
        actions={<>
          <button type="button" className="k-btn k-btn-outline" onClick={() => window.print()}>
            <Printer size={18} aria-hidden="true" />Print profile
          </button>
          {editable && !w.archived_at && (
            <Link to={`/workers/${w.id}/edit`} className="k-btn k-btn-primary"><Pencil size={18} aria-hidden="true" />Edit worker</Link>
          )}
        </>}
      />

      <div className="k-stack" style={{ marginBottom: 20 }}>
        {notice && <Notice tone="success" onDismiss={() => setNotice(null)}>{notice}</Notice>}
        {actionError && <Notice tone="error">{actionError}</Notice>}
        {error && <Notice tone="error">{`Couldn’t refresh. Showing older data. ${error}`}</Notice>}
        {w.archived_at && (
          <Notice tone="warning">
            Archived {formatDateTime(w.archived_at)}{w.archived_reason ? ` — ${w.archived_reason}` : ""}. Archived workers don’t appear in searches.
          </Notice>
        )}
      </div>

      <div className="k-detail-grid">
        <div className="k-col">
          <Panel icon={UserRound} title={w.full_name}>
            <WorkerPhoto worker={w} editable={editable && !w.archived_at} onError={setActionError}
              onChanged={async (m) => { setNotice(m); setActionError(null); await reload(); }} />
            <dl className="k-dl">
              <div><dt>Phone</dt><dd>{w.phone ?? "Not recorded"}</dd></div>
              <div><dt>Email</dt><dd>{w.email ?? "Not recorded"}</dd></div>
              <div><dt>Experience</dt><dd>{w.experience_years != null ? `${w.experience_years} years` : "Not recorded"}</dd></div>
              <div><dt>Location</dt><dd>{placeText(w)}</dd></div>
              <div><dt>Willing to travel</dt><dd>{w.willing_to_travel ? "Yes" : "No"}</dd></div>
              <div><dt>Expected daily rate</dt><dd>{w.daily_rate != null ? `₱${Number(w.daily_rate).toLocaleString("en-PH")}` : "Not recorded"}</dd></div>
              <div><dt>Own tools / PPE</dt><dd>{w.has_own_tools ? "Yes" : "No"}</dd></div>
              <div><dt>Languages</dt><dd>{w.languages.length ? w.languages.join(", ") : "Not recorded"}</dd></div>
              <div><dt>Certifications</dt><dd>{w.certifications.length ? (
                <ul style={{ margin: 0, paddingLeft: 18 }}>
                  {w.certifications.map((c, i) => {
                    const expired = c.expires_on != null && c.expires_on < manilaDate();
                    return (
                      <li key={i}>
                        {c.name}
                        {c.expires_on && <span className="k-cell-sub">{expired ? "Expired" : "Expires"} {formatDay(c.expires_on)}</span>}
                      </li>
                    );
                  })}
                </ul>
              ) : "None recorded"}</dd></div>
              <div><dt>Emergency contact</dt><dd>{[w.emergency_contact_name, w.emergency_contact_phone].filter(Boolean).join(" · ") || "Not recorded"}</dd></div>
              <div><dt>Added</dt><dd>{formatDate(new Date(w.created_at))}</dd></div>
            </dl>
            {!w.phone && !w.email && (
              <div style={{ marginTop: 18 }}><Notice tone="warning">No phone or email yet, so this worker can’t be contacted.</Notice></div>
            )}
            <p className="k-step-label" style={{ margin: "24px 0 8px" }}>Skills</p>
            <SkillBadges skills={w.skills} />
            {w.notes && (
              <>
                <p className="k-step-label" style={{ margin: "24px 0 8px" }}>Notes</p>
                <p className="k-body" style={{ whiteSpace: "pre-wrap" }}>{w.notes}</p>
              </>
            )}
          </Panel>


          <WorkerAssignmentsPanel worker={w} />
          <PastJobsPanel worker={w} editable={editable && !w.archived_at} />

          {data.sources.length > 0 && (
            <Panel title="Original message">
              {data.sources.map((s) => (
                <div key={s.id} className="k-stack">
                  <p className="k-helper" style={{ margin: 0 }}>Sent {formatDay(s.message_date)} · {s.parser_version}</p>
                  <pre className="k-source">{s.original_text}</pre>
                </div>
              ))}
            </Panel>
          )}

          <Panel icon={History} title="History" count={data.events.length}>
            {data.events.length === 0 ? (
              <p className="k-helper" style={{ margin: 0 }}>No recorded changes yet.</p>
            ) : (
              <ul className="k-activity">
                {data.events.map((e) => (
                  <li key={e.id}>
                    {e.summary}{e.actor_name ? ` · ${e.actor_name}` : ""}
                    <When iso={e.occurred_at} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="k-col">
          <Panel title="Availability">
            <div className="k-stack">
              <span><StatusPill status={a.label} tone={a.tone} /></span>
              <p className="k-body" style={{ margin: 0 }}>{a.detail}{w.availability_confirmed_at && <span className="k-print-only"> ({formatDateTime(w.availability_confirmed_at)})</span>}</p>
              {w.available_from && <p className="k-helper" style={{ margin: 0 }}>Available from {formatDay(w.available_from)}</p>}
              {a.needsConfirmation && (
                <p className="k-helper" style={{ margin: 0 }}>
                  Confirm availability after you’ve spoken with the worker. Unconfirmed workers are listed separately in Find workers.
                </p>
              )}
            </div>
          </Panel>

          <Panel icon={MapPin} title="Preferred work areas" count={data.areas.length}>
            {data.areas.length === 0
              ? <p className="k-helper" style={{ margin: 0 }}>None recorded.</p>
              : <ul className="k-activity">{data.areas.map((ar) => <li key={ar.id}>{[ar.city, ar.province].filter(Boolean).join(", ")}</li>)}</ul>}
          </Panel>

          {role === "admin" && (
            <Panel title="Record" >
              {w.archived_at ? (
                <button type="button" className="k-btn k-btn-outline k-print-hide" onClick={() => setRestoreOpen(true)}>
                  <RotateCcw size={16} aria-hidden="true" />Restore worker
                </button>
              ) : (
                <button type="button" className="k-btn k-btn-danger-outline k-print-hide" onClick={() => setArchiveOpen(true)}>
                  <Archive size={16} aria-hidden="true" />Archive worker
                </button>
              )}
            </Panel>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={archiveOpen}
        onOpenChange={setArchiveOpen}
        title={`Archive ${w.full_name}?`}
        cancelLabel="Keep worker"
        confirmLabel="Archive worker"
        busyLabel="Archiving…"
        danger
        reasonLabel="Reason (required)"
        onConfirm={async (reason) => {
          await archiveWorker(w.id, reason);
          setNotice("Worker archived.");
          await reload();
        }}
      >
        They’ll be hidden from searches and matching. Their history is kept, and you can restore them later.
      </ConfirmDialog>
      <ConfirmDialog
        open={restoreOpen}
        onOpenChange={setRestoreOpen}
        title={`Restore ${w.full_name}?`}
        cancelLabel="Keep archived"
        confirmLabel="Restore worker"
        busyLabel="Restoring…"
        onConfirm={async () => {
          await restoreWorker(w.id);
          setNotice("Worker restored.");
          await reload();
        }}
      >
        They’ll appear in searches again. Check their availability before assigning them.
      </ConfirmDialog>
    </div>
  );
}
