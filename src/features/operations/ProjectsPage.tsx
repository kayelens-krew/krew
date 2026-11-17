import { Link, Navigate, useSearchParams } from "react-router-dom";
import { Briefcase, Plus } from "lucide-react";
import { PageHeader } from "@/components/kova/PageHeader";
import { Notice } from "@/components/kova/Notice";
import { StatusPill } from "@/components/kova/StatusPill";
import { EmptyState } from "@/components/kova/EmptyState";
import { Panel } from "@/components/kova/Panel";
import { PillTabs } from "@/components/kova/Tabs";
import { useScreenData } from "@/hooks/useScreenData";
import { useRole } from "@/lib/auth";
import { can } from "@/lib/roles";
import { formatDay } from "@/lib/time";
import { listProjects, projectStatusLabel, type Staffing } from "./api";
import { useProjectRights } from "./rights";

export function StaffingLine({ s }: { s: Staffing }) {
  const filled = s.confirmed + s.deployed;
  return (
    <li className="k-staffing">
      <span><strong>{s.skill_label}</strong> · {s.deployed} deployed, {s.confirmed} confirmed, {s.proposed} proposed of {s.headcount}</span>
      {s.gap > 0
        ? <StatusPill status={`${s.gap} short`} tone="error" />
        : <StatusPill status={filled >= s.headcount ? "Filled" : "Reserved"} tone={filled >= s.headcount ? "active" : "pending"} />}
    </li>
  );
}

type View = "mine" | "current" | "archived";

export function ProjectsPage() {
  const role = useRole();
  const rights = useProjectRights();
  const [params, setParams] = useSearchParams();
  // Owners and Deployers start on their own projects; everyone else on all current projects.
  const asked = params.get("view");
  const view: View = asked === "archived" ? "archived"
    : asked === "current" || !rights.scoped ? "current"
    : "mine";
  const archived = view === "archived";
  const open = params.get("open");
  const { data: all, error, loading, reload } = useScreenData(() => listProjects(archived), [archived]);
  if (open) return <Navigate to={`/projects/${encodeURIComponent(open)}`} replace />;
  const mine = view === "mine";
  const data = all && mine ? (rights.loaded ? all.filter((p) => rights.myIds.has(p.id)) : null) : all;
  const tabs: { id: View; label: string; count?: number }[] = rights.scoped
    ? [{ id: "mine", label: "My projects", count: !archived && rights.loaded && all ? all.filter((p) => rights.myIds.has(p.id)).length : undefined },
       { id: "current", label: "All current" }, { id: "archived", label: "Archived" }]
    : [{ id: "current", label: "Current" }, { id: "archived", label: "Archived" }];

  return (
    <div className="projects-shell">
      <PageHeader eyebrow="Operations" title="Projects & sites" description="See where workers are needed." back="/"
        actions={can.manageProjects(role) && <Link to="/projects/new" className="k-btn k-btn-primary"><Plus size={18} aria-hidden="true" />Add project</Link>} />
      <div className="k-toolbar-row" style={{ marginBottom: 20 }}>
        <PillTabs label="Project list" value={view} tabs={tabs}
          onChange={(v) => setParams(v === "archived" ? { view: "archived" } : v === "current" && rights.scoped ? { view: "current" } : {})} />
      </div>
      {error && <div style={{ marginBottom: 20 }}><Notice tone="error" action={<button type="button" className="k-btn k-btn-outline" onClick={() => void reload()}>Try again</button>}>{error}</Notice></div>}
      {!data && (loading || mine) && <p className="k-helper" role="status">Loading…</p>}
      {data && data.length === 0 && mine && (
        <Panel title="My projects" padded={false}>
          <EmptyState icon={Briefcase} title="No projects of yours yet"
            action={<button type="button" className="k-btn k-btn-outline" onClick={() => setParams({ view: "current" })}>See all current projects</button>}>
            {role === "owner"
              ? "Projects you own will appear here once an Admin makes you their Project owner."
              : "Projects you deploy to will appear here once an Admin adds you to their team."}
          </EmptyState>
        </Panel>
      )}
      {data && data.length === 0 && !mine && (
        <Panel title={archived ? "Archived projects" : "Projects"} padded={false}>
          <EmptyState icon={Briefcase} title={archived ? "No archived projects" : "No projects yet"}
            action={!archived && can.manageProjects(role) && <Link to="/projects/new" className="k-btn k-btn-outline">Add project</Link>}>
            {archived ? "Archived projects keep their history and appear here." : "Add a project and its staffing needs to start matching workers."}
          </EmptyState>
        </Panel>
      )}
      {data && data.length > 0 && (
        <div className="k-card-grid k-project-grid">
          {data.map((p) => {
            const gap = p.staffing.reduce((n, s) => n + s.gap, 0);
            return (
              <article key={p.id} className="k-project-card">
                <div className="k-subcard-head">
                  <h2 className="k-h3"><Link className="k-row-link" to={`/projects/${p.id}`}>{p.name}</Link></h2>
                  <StatusPill status={p.archived_at ? "Archived" : projectStatusLabel[p.status]}
                    tone={p.archived_at ? "neutral" : p.status === "active" ? "active" : p.status === "completed" ? "neutral" : "pending"} />
                </div>
                <p className="k-helper" style={{ margin: 0 }}>
                  {[p.site_city, p.site_province].filter(Boolean).join(", ") || "Site not recorded"}
                  {p.start_date && ` · ${formatDay(p.start_date)}${p.end_date ? ` – ${formatDay(p.end_date)}` : ""}`}
                </p>
                {p.staffing.length === 0
                  ? <p className="k-helper" style={{ margin: 0 }}>No staffing needs recorded.</p>
                  : <ul className="k-activity">{p.staffing.map((s) => <StaffingLine key={s.requirement_id} s={s} />)}</ul>}
                {gap > 0 && !p.archived_at && <p className="k-mark" style={{ margin: 0 }}>{gap} more worker{gap === 1 ? "" : "s"} needed</p>}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
