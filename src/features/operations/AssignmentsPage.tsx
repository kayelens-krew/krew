import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ClipboardList } from "lucide-react";
import { PageHeader } from "@/components/kova/PageHeader";
import { Panel } from "@/components/kova/Panel";
import { Notice } from "@/components/kova/Notice";
import { StatusPill } from "@/components/kova/StatusPill";
import { EmptyState } from "@/components/kova/EmptyState";
import { useScreenData } from "@/hooks/useScreenData";
import { formatDay } from "@/lib/time";
import { assignmentStatusLabel, listAssignments, listProjects, type AssignmentStatus } from "./api";
import { AssignmentActions } from "./shared";
import { useProjectRights } from "./rights";

type Filter = AssignmentStatus | "active" | "all";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "active", label: "Active (proposed, confirmed, deployed)" },
  { value: "proposed", label: "Proposed" }, { value: "confirmed", label: "Confirmed" }, { value: "deployed", label: "Deployed" },
  { value: "completed", label: "Completed" }, { value: "cancelled", label: "Cancelled" }, { value: "all", label: "All" },
];

export function AssignmentsPage() {
  const rights = useProjectRights();
  const showActions = rights.deploysAny;
  const [params, setParams] = useSearchParams();
  const status = (FILTERS.some((f) => f.value === params.get("status")) ? params.get("status") : "active") as Filter;
  const project = params.get("project") ?? "";
  const page = Math.max(0, Number(params.get("page") ?? 0) || 0);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const { data, error, loading, reload } = useScreenData(async () => {
    const [list, projects] = await Promise.all([listAssignments({ status, project, page }), listProjects(false)]);
    return { ...list, projects };
  }, [status, project, page]);
  const update = (k: string, v: string) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); n.delete("page"); setParams(n, { replace: true }); };
  const pages = data ? Math.max(1, Math.ceil(data.total / 25)) : 1;

  return (
    <div className="assignments-shell">
      <PageHeader eyebrow="Operations" title="Assignments" description="Track workers from deployment to completion." back="/" />
      <div className="k-stack" style={{ marginBottom: 20 }}>
        {notice && <Notice tone="success" onDismiss={() => setNotice(null)}>{notice}</Notice>}
        {actionError && <Notice tone="error">{actionError}</Notice>}
        {error && <Notice tone="error" action={<button type="button" className="k-btn k-btn-outline" onClick={() => void reload()}>Try again</button>}>{error}</Notice>}
      </div>
      <Panel icon={ClipboardList} title="Assignments" count={data?.total} padded={false}
        footer={data && pages > 1 && (
          <div className="k-pager">
            <button type="button" className="k-btn k-btn-outline" disabled={page === 0} onClick={() => update("page", String(page - 1))}>Previous page</button>
            <span>Page {page + 1} of {pages}</span>
            <button type="button" className="k-btn k-btn-outline" disabled={page + 1 >= pages} onClick={() => update("page", String(page + 1))}>Next page</button>
          </div>
        )}>
        <div className="k-filters">
          <div className="k-field">
            <label className="k-label" htmlFor="as-status">Status</label>
            <select id="as-status" className="k-select" value={status} onChange={(e) => update("status", e.target.value === "active" ? "" : e.target.value)}>
              {FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
            </select>
          </div>
          <div className="k-field">
            <label className="k-label" htmlFor="as-project">Project</label>
            <select id="as-project" className="k-select" value={project} onChange={(e) => update("project", e.target.value)}>
              <option value="">All projects</option>
              {data?.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
        </div>
        {!data && loading && <p className="k-helper" role="status" style={{ padding: 25 }}>Loading…</p>}
        {data && data.rows.length === 0 && (
          <EmptyState icon={ClipboardList} title="No assignments here">
            {showActions ? "Deploy workers from Find workers or a project’s staffing needs." : "Assignments will appear here once workers are deployed."}
          </EmptyState>
        )}
        {data && data.rows.length > 0 && (
          <div className="k-table-wrap">
            <table className="k-table">
              <thead><tr><th scope="col">Worker</th><th scope="col">Project</th><th scope="col">Role</th><th scope="col">Start</th><th scope="col">Status</th>{showActions && <th scope="col"><span className="sr-only">Actions</span></th>}</tr></thead>
              <tbody>
                {data.rows.map((a) => (
                  <tr key={a.id}>
                    <td data-label="Worker"><span><Link className="k-row-link" to={`/workers/${a.worker_id}`}>{a.worker_name}</Link><span className="k-cell-sub">{a.worker_phone ?? "No phone"}</span></span></td>
                    <td data-label="Project"><span><Link to={`/projects/${a.project_id}`}>{a.project_name}</Link><span className="k-cell-sub">{[a.site_city, a.site_province].filter(Boolean).join(", ")}</span></span></td>
                    <td data-label="Role">{a.skill_label}</td>
                    <td data-label="Start">{formatDay(a.start_date)}</td>
                    <td data-label="Status"><span><StatusPill status={a.dismissed ? "Dismissed" : assignmentStatusLabel[a.status]} />{a.cancel_reason && <span className="k-cell-sub">{a.cancel_reason}</span>}</span></td>
                    {showActions && <td data-label="Actions">{rights.canDeploy(a.project_id) && <AssignmentActions a={a} onDone={async (m) => { setNotice(m); setActionError(null); await reload(); }} onError={setActionError} />}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
