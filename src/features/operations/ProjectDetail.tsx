import { useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { Archive, Briefcase, ClipboardList, FolderX, History, ListChecks, Pencil, RotateCcw, Trash2, UserPlus } from "lucide-react";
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
import { formatDay } from "@/lib/time";
import { findWorkersLink } from "./findLink";
import { listSkills } from "@/features/workers/api";
import {
  ACTIVE, archiveProject, assignmentStatusLabel, getProject, listShortlists, projectStatusLabel, removeRequirement,
  restoreProject, setRequirement,
} from "./api";
import { ActivityList, AssignmentActions } from "./shared";
import { StaffingLegend, StaffingLine } from "./Staffing";
import { ProjectTeam } from "./ProjectTeam";
import { ApplyLinksPanel } from "@/features/apply/ApplyLinks";
import { useProjectRights } from "./rights";

export function ProjectDetailPage() {
  const { id = "" } = useParams();
  const role = useRole();
  const admin = can.manageProjects(role);
  const rights = useProjectRights();
  const location = useLocation();
  const [notice, setNotice] = useState<string | null>((location.state as { notice?: string } | null)?.notice ?? null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [newSkill, setNewSkill] = useState("");
  const [newCount, setNewCount] = useState("1");
  const [savingReq, setSavingReq] = useState(false);

  const { data, error, loading, reload } = useScreenData(async () => {
    const [detail, skills, shortlists] = await Promise.all([getProject(id), listSkills(), listShortlists(id)]);
    return { ...detail, skills, shortlists };
  }, [id]);

  if (!data && loading) return <p className="k-helper" role="status">Loading…</p>;
  if (!data) return <Notice tone="error" action={<button type="button" className="k-btn k-btn-outline" onClick={() => void reload()}>Try again</button>}>{error}</Notice>;
  const p = data.project;
  if (!p) {
    return (
      <>
        <PageHeader eyebrow="Operations" title="Project" back="/projects" />
        <Panel title="Project" padded={false}>
          <EmptyState icon={FolderX} title="Project not found" action={<Link className="k-btn k-btn-outline" to="/projects">Go to projects</Link>}>
            It doesn’t exist or you don’t have access to it.
          </EmptyState>
        </Panel>
      </>
    );
  }
  const editable = admin && !p.archived_at;
  // Staffing needs: Admin or the project's owner. Finding and assigning workers: Admin or its Deployers.
  const canRequest = rights.canRequest(p.id) && !p.archived_at;
  const canDeploy = rights.canDeploy(p.id);
  const active = data.assignments.filter((a) => ACTIVE.includes(a.status));
  const past = data.assignments.filter((a) => !ACTIVE.includes(a.status));
  const unusedSkills = data.skills.filter((s) => !data.staffing.some((r) => r.skill_id === s.id));
  const findLink = (skillId: string) => findWorkersLink(p, skillId);
  const done = async (m: string) => { setNotice(m); setActionError(null); await reload(); };

  return (
    <div className="projects-shell">
      <PageHeader eyebrow="Operations" title="Project" description={p.name} back="/projects"
        actions={editable && <Link to={`/projects/${p.id}/edit`} className="k-btn k-btn-outline"><Pencil size={18} aria-hidden="true" />Edit project</Link>} />

      <div className="k-stack" style={{ marginBottom: 20 }}>
        {notice && <Notice tone="success" onDismiss={() => setNotice(null)}>{notice}</Notice>}
        {actionError && <Notice tone="error">{actionError}</Notice>}
        {error && <Notice tone="error">{`Couldn’t refresh. Showing older data. ${error}`}</Notice>}
        {p.archived_at && <Notice tone="warning">Archived{p.archived_reason ? ` — ${p.archived_reason}` : ""}. Its assignments and history are kept.</Notice>}
      </div>

      <div className="k-detail-grid">
        <div className="k-col">
          <Panel icon={Briefcase} title={p.name} tools={<StatusPill status={projectStatusLabel[p.status]} />}>
            <dl className="k-dl">
              <div><dt>Site</dt><dd>{[p.site_city, p.site_province].filter(Boolean).join(", ") || "Not recorded"}</dd></div>
              <div><dt>Address</dt><dd>{p.site_address ?? "Not recorded"}</dd></div>
              <div><dt>Dates</dt><dd>{p.start_date ? `${formatDay(p.start_date)}${p.end_date ? ` – ${formatDay(p.end_date)}` : ""}` : "Not set"}</dd></div>
            </dl>
            {p.notes && <p className="k-body" style={{ whiteSpace: "pre-wrap", margin: "20px 0 0" }}>{p.notes}</p>}
          </Panel>

          <Panel icon={ListChecks} title="Staffing needs" count={data.staffing.length}>
            <div className="k-stack">
              {data.staffing.length === 0 && <p className="k-helper" style={{ margin: 0 }}>No staffing needs yet.</p>}
              {data.staffing.length > 0 && <StaffingLegend />}
              <ul className="k-activity">
                {data.staffing.map((s) => (
                  <li key={s.requirement_id} className="k-staffing-row">
                    <ul className="k-activity" style={{ flex: 1 }}><StaffingLine s={s} /></ul>
                    {(canRequest || (canDeploy && !p.archived_at && s.gap > 0)) && (
                      <div className="k-toolbar-row">
                        {canDeploy && !p.archived_at && s.gap > 0 && <Link className="k-btn k-btn-primary" to={findLink(s.skill_id)}><UserPlus size={16} aria-hidden="true" />Find {s.skill_label.toLowerCase()}s</Link>}
                        {canRequest && <>
                        <label className="sr-only" htmlFor={`hc-${s.requirement_id}`}>Workers needed for {s.skill_label}</label>
                        <input id={`hc-${s.requirement_id}`} className="k-input" style={{ width: 90 }} type="number" min={1} max={500} defaultValue={s.headcount}
                          onBlur={async (e) => {
                            const n = Number(e.target.value);
                            if (!Number.isInteger(n) || n < 1 || n === s.headcount) return;
                            try { await setRequirement(p.id, s.skill_id, n, s.requirement_id); await done(`${s.skill_label}: now ${n} needed.`); }
                            catch (err) { setActionError(friendlyError(err)); }
                          }} />
                        </>}
                        {canRequest && s.proposed + s.confirmed + s.deployed === 0 && (
                          <button type="button" className="k-btn k-btn-danger-outline" aria-label={`Remove ${s.skill_label} need`}
                            onClick={async () => { try { await removeRequirement(s.requirement_id); await done(`Removed the ${s.skill_label} need.`); } catch (err) { setActionError(friendlyError(err)); } }}>
                            <Trash2 size={16} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              {canRequest && unusedSkills.length > 0 && (
                <form className="k-toolbar-row" style={{ alignItems: "flex-end" }} onSubmit={async (e) => {
                  e.preventDefault();
                  const n = Number(newCount);
                  if (!newSkill || !Number.isInteger(n) || n < 1) return;
                  setSavingReq(true);
                  try { await setRequirement(p.id, newSkill, n); setNewSkill(""); setNewCount("1"); await done("Staffing need added."); }
                  catch (err) { setActionError(friendlyError(err)); }
                  finally { setSavingReq(false); }
                }}>
                  <div className="k-field" style={{ minWidth: 200 }}>
                    <label className="k-label" htmlFor="req-skill">Skill</label>
                    <select id="req-skill" className="k-select" value={newSkill} onChange={(e) => setNewSkill(e.target.value)}>
                      <option value="">Choose a skill</option>
                      {unusedSkills.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                    </select>
                  </div>
                  <div className="k-field" style={{ width: 120 }}>
                    <label className="k-label" htmlFor="req-count">Workers needed</label>
                    <input id="req-count" className="k-input" type="number" min={1} max={500} value={newCount} onChange={(e) => setNewCount(e.target.value)} />
                  </div>
                  <button type="submit" className="k-btn k-btn-outline" disabled={!newSkill || savingReq}>{savingReq ? "Saving…" : "Add need"}</button>
                </form>
              )}
            </div>
          </Panel>

          <Panel icon={ClipboardList} title="Assigned workers" count={active.length} padded={false}>
            {active.length === 0
              ? <EmptyState icon={ClipboardList} title="No assignments for this project">Deployed workers will appear here.</EmptyState>
              : (
                <div className="k-table-wrap">
                  <table className="k-table">
                    <thead><tr><th scope="col">Worker</th><th scope="col">Role</th><th scope="col">Start</th><th scope="col">Status</th>{canDeploy && <th scope="col"><span className="sr-only">Actions</span></th>}</tr></thead>
                    <tbody>
                      {active.map((a) => (
                        <tr key={a.id}>
                          <td data-label="Worker"><span><Link className="k-row-link" to={`/workers/${a.worker_id}`}>{a.worker_name}</Link><span className="k-cell-sub">{a.worker_phone ?? "No phone"}</span></span></td>
                          <td data-label="Role">{a.skill_label}</td>
                          <td data-label="Start">{formatDay(a.start_date)}</td>
                          <td data-label="Status"><StatusPill status={assignmentStatusLabel[a.status]} /></td>
                          {canDeploy && <td data-label="Actions"><AssignmentActions a={a} onDone={done} onError={setActionError} /></td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
          </Panel>

          {past.length > 0 && (
            <Panel title="Past assignments" count={past.length} padded={false}>
              <div className="k-table-wrap">
                <table className="k-table">
                  <thead><tr><th scope="col">Worker</th><th scope="col">Role</th><th scope="col">Outcome</th></tr></thead>
                  <tbody>
                    {past.map((a) => (
                      <tr key={a.id}>
                        <td data-label="Worker"><Link className="k-row-link" to={`/workers/${a.worker_id}`}>{a.worker_name}</Link></td>
                        <td data-label="Role">{a.skill_label}</td>
                        <td data-label="Outcome">
                          <span><StatusPill status={a.dismissed ? "Dismissed" : assignmentStatusLabel[a.status]} />
                            {a.cancel_reason && <span className="k-cell-sub">{a.cancel_reason}</span>}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
        </div>

        <div className="k-col">
          <ProjectTeam project={p} admin={admin} onDone={done} onError={setActionError} />
          {canDeploy && !p.archived_at && p.status !== "completed" && <ApplyLinksPanel projectId={p.id} projectName={p.name} canEdit />}
          {data.shortlists.length > 0 && (
            <Panel title="Shortlists" count={data.shortlists.length}>
              <ul className="k-activity">{data.shortlists.map((s) => <li key={s.id}><Link to={`/shortlists/${s.id}`}>{s.name}</Link></li>)}</ul>
            </Panel>
          )}
          <Panel icon={History} title="Activity"><ActivityList events={data.events} /></Panel>
          {admin && (
            <Panel title="Record">
              {p.archived_at
                ? <button type="button" className="k-btn k-btn-outline" onClick={() => setRestoreOpen(true)}><RotateCcw size={16} aria-hidden="true" />Restore project</button>
                : <button type="button" className="k-btn k-btn-danger-outline" onClick={() => setArchiveOpen(true)}><Archive size={16} aria-hidden="true" />Archive project</button>}
            </Panel>
          )}
        </div>
      </div>

      <ConfirmDialog open={archiveOpen} onOpenChange={setArchiveOpen} title={`Archive ${p.name}?`} cancelLabel="Keep project"
        confirmLabel="Archive project" busyLabel="Archiving…" danger reasonLabel="Reason (required)"
        onConfirm={async (reason) => { await archiveProject(p.id, reason); await done("Project archived. Its history is kept."); }}>
        Active assignments must be completed or cancelled first. Nothing is deleted.
      </ConfirmDialog>
      <ConfirmDialog open={restoreOpen} onOpenChange={setRestoreOpen} title={`Restore ${p.name}?`} cancelLabel="Keep archived"
        confirmLabel="Restore project" busyLabel="Restoring…"
        onConfirm={async () => { await restoreProject(p.id); await done("Project restored."); }}>
        It will appear with current projects again.
      </ConfirmDialog>
    </div>
  );
}
