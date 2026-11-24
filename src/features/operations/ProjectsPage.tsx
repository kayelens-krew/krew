import { Link, Navigate, useSearchParams } from "react-router-dom";
import { Briefcase, CalendarDays, CircleCheck, MapPin, Plus, UserPlus } from "lucide-react";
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
import { listProjects, projectStatusLabel, type Project, type Staffing } from "./api";
import { StaffingLegend, StaffingLine } from "./Staffing";
import { useProjectRights } from "./rights";
import { findWorkersLink } from "./findLink";

/** Where a project is and when: icon + text, skipped when not recorded. */
export function ProjectMeta({ p }: { p: Pick<Project, "site_city" | "site_province" | "start_date" | "end_date"> }) {
  const site = [p.site_city, p.site_province].filter(Boolean).join(", ");
  return (
    <p className="k-meta">
      <span><MapPin size={14} aria-hidden="true" />{site || "Site not recorded"}</span>
      {p.start_date && <span><CalendarDays size={14} aria-hidden="true" />{formatDay(p.start_date)}{p.end_date ? ` – ${formatDay(p.end_date)}` : ""}</span>}
    </p>
  );
}

/** The project's total in one pill: how many workers it still needs, or that it's staffed. */
function ProjectNeedPill({ staffing }: { staffing: Staffing[] }) {
  const gap = staffing.reduce((n, s) => n + s.gap, 0);
  if (staffing.length === 0) return null;
  return gap > 0
    ? <span className="k-pill k-pill-icon k-pill-error"><UserPlus size={14} aria-hidden="true" />{gap} worker{gap === 1 ? "" : "s"} needed</span>
    : <span className="k-pill k-pill-icon k-pill-success"><CircleCheck size={14} aria-hidden="true" />Fully staffed</span>;
}

type View = "mine" | "current" | "archived";

const isShort = (p: Project & { staffing: Staffing[] }) => !p.archived_at && p.staffing.some((s) => s.gap > 0);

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
  const scoped = all && mine ? (rights.loaded ? all.filter((p) => rights.myIds.has(p.id)) : null) : all;
  // Projects that still need workers come first (keeping start-date order within each group).
  const q = (params.get("q") ?? "").trim().toLowerCase();
  const onlyShort = params.get("short") === "1";
  const shortCount = scoped?.filter(isShort).length ?? 0;
  const data = scoped && [...scoped]
    .filter((p) => (!q || `${p.name} ${p.site_city ?? ""} ${p.site_province ?? ""}`.toLowerCase().includes(q)) && (!onlyShort || isShort(p)))
    .sort((a, b) => Number(isShort(b)) - Number(isShort(a)));
  const setFilter = (k: string, v: string) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); setParams(n, { replace: true }); };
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
      {scoped && scoped.length > 0 && (
        <div className="k-filters k-project-filters" role="search">
          <div className="k-field">
            <label className="k-label" htmlFor="p-q">Project or place</label>
            <input id="p-q" className="k-input" type="search" value={params.get("q") ?? ""}
              onChange={(e) => setFilter("q", e.target.value)} placeholder="Search by name, city or province" />
          </div>
          {!archived && (
            <label className="k-check" style={{ alignSelf: "end", paddingBottom: 10 }}>
              <input type="checkbox" checked={onlyShort} onChange={(e) => setFilter("short", e.target.checked ? "1" : "")} />
              Only projects short of workers ({shortCount})
            </label>
          )}
        </div>
      )}
      {error && <div style={{ marginBottom: 20 }}><Notice tone="error" action={<button type="button" className="k-btn k-btn-outline" onClick={() => void reload()}>Try again</button>}>{error}</Notice></div>}
      {!data && (loading || mine) && <p className="k-helper" role="status">Loading…</p>}
      {scoped && scoped.length === 0 && mine && (
        <Panel title="My projects" padded={false}>
          <EmptyState icon={Briefcase} title="No projects of yours yet"
            action={<button type="button" className="k-btn k-btn-outline" onClick={() => setParams({ view: "current" })}>See all current projects</button>}>
            {role === "owner"
              ? "Projects you own will appear here once an Admin makes you their Project owner."
              : "Projects you deploy to will appear here once an Admin adds you to their team."}
          </EmptyState>
        </Panel>
      )}
      {scoped && scoped.length === 0 && !mine && (
        <Panel title={archived ? "Archived projects" : "Projects"} padded={false}>
          <EmptyState icon={Briefcase} title={archived ? "No archived projects" : "No projects yet"}
            action={!archived && can.manageProjects(role) && <Link to="/projects/new" className="k-btn k-btn-outline">Add project</Link>}>
            {archived ? "Archived projects keep their history and appear here." : "Add a project and its staffing needs to start matching workers."}
          </EmptyState>
        </Panel>
      )}
      {scoped && scoped.length > 0 && data && data.length === 0 && (
        <Panel title="Projects" padded={false}>
          <EmptyState icon={Briefcase} title={onlyShort && !q ? "No project is short of workers" : "No projects match"}
            action={<button type="button" className="k-btn k-btn-outline" onClick={() => { const n = new URLSearchParams(params); n.delete("q"); n.delete("short"); setParams(n, { replace: true }); }}>Show all projects</button>}>
            {onlyShort && !q ? "Every staffing need is covered." : "Try another name or place."}
          </EmptyState>
        </Panel>
      )}
      {data && data.length > 0 && (
        <>
        {data.some((p) => p.staffing.length > 0) && <div style={{ marginBottom: 14 }}><StaffingLegend /></div>}
        <div className="k-card-grid k-project-grid">
          {data.map((p) => (
            <article key={p.id} className={`k-project-card${isShort(p) ? " is-short" : ""}`}>
              <div className="k-subcard-head">
                <h2 className="k-h3"><Link className="k-row-link" to={`/projects/${p.id}`}>{p.name}</Link></h2>
                <StatusPill status={p.archived_at ? "Archived" : projectStatusLabel[p.status]}
                  tone={p.archived_at ? "neutral" : p.status === "active" ? "active" : p.status === "completed" ? "neutral" : "pending"} />
              </div>
              <ProjectMeta p={p} />
              {!p.archived_at && <div><ProjectNeedPill staffing={p.staffing} /></div>}
              {p.staffing.length === 0
                ? <p className="k-helper" style={{ margin: 0 }}>No staffing needs recorded.</p>
                : <ul className="k-activity">{p.staffing.map((s) => {
                    // A Deployer goes straight to Find workers for a need still short; everyone else opens the project.
                    const find = !p.archived_at && s.gap > 0 && rights.canDeploy(p.id);
                    return <StaffingLine key={s.requirement_id} s={s}
                      to={find ? findWorkersLink(p, s.skill_id) : `/projects/${p.id}`}
                      title={find ? `Find ${s.skill_label.toLowerCase()} workers` : `Open ${p.name}`} />;
                  })}</ul>}
            </article>
          ))}
        </div>
        </>
      )}
    </div>
  );
}
