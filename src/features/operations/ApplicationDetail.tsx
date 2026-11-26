import { useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { FileText, FileX, History, MessageSquareText, Pencil } from "lucide-react";
import { PageHeader } from "@/components/kova/PageHeader";
import { Panel } from "@/components/kova/Panel";
import { Notice } from "@/components/kova/Notice";
import { StatusPill } from "@/components/kova/StatusPill";
import { EmptyState } from "@/components/kova/EmptyState";
import { ConfirmDialog } from "@/components/kova/Dialogs";
import { useScreenData } from "@/hooks/useScreenData";
import { useRole } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { can } from "@/lib/roles";
import { formatDate, formatDateTime, formatDay } from "@/lib/time";
import { listSkills } from "@/features/workers/api";
import { applicationStatusLabel, approveApplication, getApplication, rejectApplication, startReview } from "./api";
import { ActivityList } from "./shared";

export function ApplicationDetailPage() {
  const { id = "" } = useParams();
  const role = useRole();
  const location = useLocation();
  const [notice, setNotice] = useState<string | null>((location.state as { notice?: string } | null)?.notice ?? null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [approveOpen, setApproveOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { data, error, loading, reload } = useScreenData(async () => {
    const [detail, skills] = await Promise.all([getApplication(id), listSkills()]);
    return { ...detail, skills };
  }, [id]);

  if (!data && loading) return <p className="k-helper" role="status">Loading…</p>;
  if (!data) return <Notice tone="error" action={<button type="button" className="k-btn k-btn-outline" onClick={() => void reload()}>Try again</button>}>{error}</Notice>;
  const a = data.app;
  if (!a) {
    return (
      <>
        <PageHeader eyebrow="Recruitment" title="Application" back="/applications" />
        <Panel title="Application" padded={false}>
          <EmptyState icon={FileX} title="Application not found" action={<Link className="k-btn k-btn-outline" to="/applications">Go to applications</Link>}>
            It doesn’t exist or you don’t have access to it.
          </EmptyState>
        </Panel>
      </>
    );
  }
  const admin = can.manageApplications(role);
  const open = a.status === "new" || a.status === "under_review";
  const skillNames = a.skill_ids.map((s) => {
    const label = data.skills.find((x) => x.id === s)?.label ?? "Unknown skill";
    const y = a.skill_years?.[s];
    return y != null && y !== "" ? `${label} · ${y} ${Number(y) === 1 ? "yr" : "yrs"}` : label;
  });

  return (
    <div className="applications-shell">
      <PageHeader eyebrow="Recruitment" title="Application" description={a.full_name} back="/applications"
        actions={admin && open && (<>
          <Link to={`/applications/${a.id}/edit`} className="k-btn k-btn-outline"><Pencil size={18} aria-hidden="true" />Edit application</Link>
          {a.status === "new" && (
            <button type="button" className="k-btn k-btn-outline" disabled={busy} onClick={async () => {
              setBusy(true);
              setActionError(null);
              try { await startReview(a.id); setNotice("Marked as under review."); await reload(); } catch (e) { setActionError(friendlyError(e)); } finally { setBusy(false); }
            }}>{busy ? "Saving…" : "Start review"}</button>
          )}
          <button type="button" className="k-btn k-btn-danger-outline" onClick={() => setRejectOpen(true)}>Reject application</button>
          <button type="button" className="k-btn k-btn-primary" onClick={() => setApproveOpen(true)}>Approve application</button>
        </>)} />

      <div className="k-stack" style={{ marginBottom: 20 }}>
        {notice && <Notice tone="success" onDismiss={() => setNotice(null)}>{notice}</Notice>}
        {actionError && <Notice tone="error">{actionError}</Notice>}
        {error && <Notice tone="error">{`Couldn’t refresh. Showing older data. ${error}`}</Notice>}
        {a.status === "approved" && a.worker_id && (
          <Notice tone="success">Approved {a.decided_at && formatDateTime(a.decided_at)}. <Link to={`/workers/${a.worker_id}`}>Open the worker profile</Link>.</Notice>
        )}
        {a.status === "rejected" && <Notice tone="info">Rejected {a.decided_at && formatDateTime(a.decided_at)}{a.decision_note ? ` — ${a.decision_note}` : ""}.</Notice>}
      </div>

      <div className="k-detail-grid">
        <div className="k-col">
          <Panel icon={FileText} title={a.full_name} tools={<StatusPill status={applicationStatusLabel[a.status]} />}>
            <dl className="k-dl">
              <div><dt>Phone</dt><dd>{a.phone ?? "Not recorded"}</dd></div>
              <div><dt>Email</dt><dd>{a.email ?? "Not recorded"}</dd></div>
              <div><dt>Location</dt><dd>{[a.city, a.province].filter(Boolean).join(", ") || "Not recorded"}</dd></div>
              <div><dt>Experience</dt><dd>{a.experience_years != null ? `${a.experience_years} years` : "Not recorded"}</dd></div>
              <div><dt>Available from</dt><dd>{a.available_from ? formatDay(a.available_from) : "Not stated"}</dd></div>
              <div><dt>Received</dt><dd>{formatDate(new Date(a.created_at))}</dd></div>
              {a.apply_links && <div><dt>Came through</dt><dd>Apply link “{a.apply_links.label}”</dd></div>}
              {a.projects && a.project_id && <div><dt>Applied for</dt><dd><Link to={`/projects/${a.project_id}`}>{a.projects.name}</Link></dd></div>}
            </dl>
            <p className="k-step-label" style={{ margin: "24px 0 8px" }}>Requested skills</p>
            <span className="k-skills">{skillNames.length ? skillNames.map((s) => <span key={s} className="k-badge">{s}</span>) : <span className="k-helper">None — add a skill before approving</span>}</span>
            {(a.availability_note || a.notes) && (
              <>
                <p className="k-step-label" style={{ margin: "24px 0 8px" }}>Notes</p>
                {a.availability_note && <p className="k-body" style={{ margin: "0 0 6px" }}>Availability: {a.availability_note}</p>}
                {a.notes && <p className="k-body" style={{ whiteSpace: "pre-wrap", margin: 0 }}>{a.notes}</p>}
              </>
            )}
          </Panel>
          {a.original_message && (
            <Panel icon={MessageSquareText} title="Original message">
              <p className="k-helper" style={{ marginTop: 0 }}>Sent {a.message_date && formatDay(a.message_date)} · {a.parser_version}</p>
              <pre className="k-source">{a.original_message}</pre>
            </Panel>
          )}
        </div>
        <div className="k-col">
          <Panel icon={History} title="History"><ActivityList events={data.events} /></Panel>
        </div>
      </div>

      <ConfirmDialog open={approveOpen} onOpenChange={setApproveOpen} title={`Approve ${a.full_name}?`}
        cancelLabel="Go back" confirmLabel="Approve application" busyLabel="Approving…"
        onConfirm={async () => {
          const r = await approveApplication(a.id, "");
          setNotice(r.already_approved ? "This application was already approved." : "Application approved. A worker profile was created.");
          await reload();
        }}>
        This creates one worker profile from the reviewed details. Their availability will still need confirming.
      </ConfirmDialog>
      <ConfirmDialog open={rejectOpen} onOpenChange={setRejectOpen} title={`Reject ${a.full_name}?`}
        cancelLabel="Keep application" confirmLabel="Reject application" busyLabel="Rejecting…" danger reasonLabel="Reason (required)"
        onConfirm={async (reason) => { await rejectApplication(a.id, reason); setNotice("Application rejected. It stays in the history."); await reload(); }}>
        No worker profile is created. The application is kept as a record.
      </ConfirmDialog>
    </div>
  );
}
