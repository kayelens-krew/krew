import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  BadgeAlert, Briefcase, CalendarClock, ChevronRight, CircleCheck, ClipboardList, Clock, FileText, FolderKanban, MapPin, Search,
  UserCheck, UserPlus, Users,
  type LucideIcon,
} from "lucide-react";
import { Panel } from "@/components/kova/Panel";
import { Notice } from "@/components/kova/Notice";
import { StatusPill } from "@/components/kova/StatusPill";
import { ActivityList } from "@/features/operations/shared";
import { useScreenData } from "@/hooks/useScreenData";
import { useFreshDays } from "@/hooks/useSettings";
import { useAuth, useExtras, useRole } from "@/lib/auth";
import { can, roleLabel, type Extras, type Role } from "@/lib/roles";
import { supabase } from "@/lib/supabase";
import { must } from "@/lib/errors";
import { loadHomeCounts, loadWorkerRequests, type HomeCounts } from "./api";
import { findWorkersLink } from "@/features/operations/findLink";
import { NeedPill, StaffingBar, StageCounts, staffingSummary } from "@/features/operations/Staffing";
import { daysAgoText } from "@/lib/time";
import { useProjectRights } from "@/features/operations/rights";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

interface ExpiringCert { worker_id: string; full_name: string; certification: string; expires_on: string; days_left: number }

/** Certifications due within 30 days or expired in the last 30 (migration 0017). */
async function loadExpiring(): Promise<ExpiringCert[]> {
  return must(await supabase!.rpc("expiring_certifications", { p_days: 30 })) as ExpiringCert[];
}

/** What the person's to-do list and tiles are worked out from. `mine` holds an owner's or Deployer's projects. */
interface HomeData { c: HomeCounts; mine: Set<string>; certs: ExpiringCert[] | null; freshDays: number }

/* ---------- Needs your attention: only things this person can act on ---------- */

interface Todo {
  key: string;
  icon: LucideIcon;
  tone: "warning" | "error";
  /** The count, or 0 to leave the item out. */
  count: (d: HomeData) => number;
  title: (n: number, d: HomeData) => string;
  detail: (n: number, d: HomeData) => string;
  /** A screen, or "#id" for a panel further down Home. */
  to: string;
  show: (r: Role, x: Extras) => boolean;
}

const mineGaps = (d: HomeData) => d.c.gaps.filter((g) => d.mine.has(g.project_id));
const urgentCerts = (d: HomeData) => (d.certs ?? []).filter((c) => c.days_left <= 7);

const TODOS: Todo[] = [
  {
    key: "requests", icon: UserPlus, tone: "error", to: "#requests",
    show: (r) => r === "deployer",
    count: (d) => mineGaps(d).reduce((n, g) => n + g.gap, 0),
    title: (n) => `Find ${plural(n, "worker")} for your projects`,
    detail: (_n, d) => `Project owners asked for them on ${plural(new Set(mineGaps(d).map((g) => g.project_id)).size, "project")}.`,
  },
  {
    key: "applications", icon: FileText, tone: "warning", to: "/applications",
    show: (r) => r === "admin",
    count: (d) => d.c.pendingApplications ?? 0,
    title: (n) => `Review ${plural(n, "application")}`,
    detail: () => "New or under review. Approve or reject each one.",
  },
  {
    key: "staffing", icon: Briefcase, tone: "error", to: "#staffing",
    show: (r) => r === "admin",
    count: (d) => d.c.gaps.reduce((n, g) => n + g.gap, 0),
    title: (n) => `Fill ${plural(n, "open spot")}`,
    detail: (_n, d) => `Across ${plural(d.c.staffingGaps ?? 0, "project")}. Find and propose workers for each need.`,
  },
  {
    key: "availability", icon: CalendarClock, tone: "warning", to: "/workers/availability",
    show: can.editWorkers,
    count: (d) => d.c.needsConfirmation ?? 0,
    title: (n) => `Confirm availability for ${plural(n, "worker")}`,
    detail: (_n, d) => `Never confirmed, or older than ${d.freshDays} days. Call them, then confirm.`,
  },
  {
    key: "certs", icon: BadgeAlert, tone: "warning", to: "#certifications",
    show: can.editWorkers,
    count: (d) => urgentCerts(d).length,
    title: (n) => `Renew ${plural(n, "certification")}`,
    detail: (_n, d) => {
      const expired = urgentCerts(d).filter((c) => c.days_left < 0).length;
      const soon = urgentCerts(d).length - expired;
      return [expired && `${expired} expired`, soon && `${soon} expire within 7 days`].filter(Boolean).join(", ") + ".";
    },
  },
];

/** "Clear for now" lines per role, so an empty list still says what's being watched. */
const ALL_CLEAR: Record<Role, string> = {
  admin: "No applications, staffing gaps or availability checks are waiting.",
  contributor: "Every worker’s availability is fresh and no certification is about to expire.",
  deployer: "Every staffing need on your projects is covered.",
  owner: "Nothing needs you right now. Add a staffing need on a project when you want workers.",
  viewer: "You can look up workers, projects and reports. Ask an Admin if you need to change something.",
};

interface TodoItem { key: string; icon: LucideIcon; tone: Todo["tone"]; to: string; title: string; detail: string }

function NeedsAttention({ items, role }: { items: TodoItem[] | null; role: Role }) {
  return (
    <section className="k-todo" aria-labelledby="todo-title">
      <h2 id="todo-title" className="k-todo-title">Needs your attention</h2>
      {!items ? (
        <p className="k-helper" role="status" style={{ margin: 0 }}>Checking…</p>
      ) : items.length === 0 ? (
        <p className="k-todo-clear"><CircleCheck size={20} aria-hidden="true" /><span><strong>You’re all caught up.</strong> {ALL_CLEAR[role]}</span></p>
      ) : (
        <ul className="k-todo-list">
          {items.map((t) => {
            const body: ReactNode = (<>
              <span className={`k-todo-icon tone-${t.tone}`} aria-hidden="true"><t.icon size={18} /></span>
              <span className="k-todo-text">
                <strong>{t.title}</strong>
                <small>{t.detail}</small>
              </span>
              <ChevronRight className="k-todo-go" size={18} aria-hidden="true" />
            </>);
            return (
              <li key={t.key}>
                {t.to.startsWith("#")
                  ? <a className={`k-todo-item tone-${t.tone}`} href={t.to}>{body}</a>
                  : <Link className={`k-todo-item tone-${t.tone}`} to={t.to}>{body}</Link>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
/* ---------- At a glance: figures to know, not act on ---------- */

interface Glance { label: string; to: string; icon: LucideIcon; value: (d: HomeData) => number | null }
const G = {
  workers: { label: "Workers", to: "/workers", icon: Users, value: (d) => d.c.workers },
  available: { label: "Available now", to: "/workers/find", icon: UserCheck, value: (d) => d.c.available },
  assignments: { label: "Active assignments", to: "/assignments", icon: ClipboardList, value: (d) => d.c.activeAssignments },
  projects: { label: "Open projects", to: "/projects", icon: Briefcase, value: (d) => d.c.openProjects },
  myProjects: { label: "My projects", to: "/projects", icon: FolderKanban, value: (d) => d.mine.size },
  myShort: { label: "My projects short of workers", to: "/projects", icon: Briefcase,
    value: (d) => new Set(mineGaps(d).map((g) => g.project_id)).size },
  short: { label: "Projects short of workers", to: "/projects", icon: Briefcase, value: (d) => d.c.staffingGaps },
} satisfies Record<string, Glance>;

const GLANCE: Record<Role, Glance[]> = {
  admin: [G.workers, G.available, G.projects, G.assignments],
  contributor: [G.workers, G.available, G.assignments],
  owner: [G.myProjects, G.myShort, G.assignments, G.available],
  deployer: [G.myProjects, G.available, G.assignments],
  viewer: [G.workers, G.available, G.short, G.assignments],
};

/* ---------- Panels ---------- */

const dueText = (d: number) => d < 0 ? `Expired ${-d} day${d === -1 ? "" : "s"} ago` : d === 0 ? "Expires today"
  : d === 1 ? "Expires tomorrow" : `${d} days left`;

const CERT_ROWS = 8;

/** For the people who keep worker records: what needs renewing, expired first. */
function ExpiringCertifications({ data, error }: { data: ExpiringCert[] | null; error: string | null }) {
  if (error) return <Panel title="Certifications expiring"><Notice tone="error">{error}</Notice></Panel>;
  if (!data) return null;
  const expired = data.filter((c) => c.days_left < 0);
  const soon = data.filter((c) => c.days_left >= 0);
  const group = (title: string, rows: ExpiringCert[], room: number) => rows.length > 0 && (
    <>
      <li className="k-list-heading">{title} · {rows.length}</li>
      {rows.slice(0, room).map((c) => (
        <li key={`${c.worker_id}-${c.certification}-${c.expires_on}`} className="k-staffing">
          <span><Link to={`/workers/${c.worker_id}`}>{c.full_name}</Link> · {c.certification}</span>
          <StatusPill status={dueText(c.days_left)} tone={c.days_left < 0 ? "error" : c.days_left <= 7 ? "warning" : "info"} />
        </li>
      ))}
      {rows.length > room && <li className="k-helper">And {rows.length - room} more. Open a worker to update their certifications.</li>}
    </>
  );
  const expiredRoom = Math.min(expired.length, CERT_ROWS - Math.min(soon.length, 3));
  return (
    <div id="certifications" className="k-anchor">
      <Panel title="Certifications expiring" count={data.length}>
        {data.length === 0 ? (
          <p className="k-helper" style={{ margin: 0 }}>No certification expires in the next 30 days.</p>
        ) : (
          <ul className="k-activity">
            {group("Expired", expired, expiredRoom)}
            {group("Expiring within 30 days", soon, CERT_ROWS - expiredRoom)}
          </ul>
        )}
      </Panel>
    </div>
  );
}

const GAP_PROJECTS = 6;

/** Projects short of workers, one line per project with what each still needs. */
function StaffingGaps({ gaps }: { gaps: HomeCounts["gaps"] }) {
  const byProject = new Map<string, { id: string; name: string; short: number; needs: string[] }>();
  for (const g of gaps) {
    const p = byProject.get(g.project_id) ?? { id: g.project_id, name: g.project_name, short: 0, needs: [] };
    p.short += g.gap;
    p.needs.push(`${g.gap} ${g.skill_label}`);
    byProject.set(g.project_id, p);
  }
  const projects = [...byProject.values()].sort((a, b) => b.short - a.short);
  return (
    <div id="staffing" className="k-anchor">
      <Panel icon={Briefcase} title="Staffing gaps" count={projects.length}
        footer={projects.length > GAP_PROJECTS && <Link to="/projects">See all {projects.length} projects on Projects &amp; sites</Link>}>
        {projects.length === 0 ? (
          <p className="k-helper" style={{ margin: 0 }}>No open project is short of workers.</p>
        ) : (
          <ul className="k-activity">
            {projects.slice(0, GAP_PROJECTS).map((p) => (
              <li key={p.id} className="k-staffing">
                <span>
                  <Link to={`/projects/${p.id}`}>{p.name}</Link>
                  <span className="k-cell-sub">Needs {p.needs.join(", ")}</span>
                </span>
                <StatusPill status={`${p.short} short`} tone="error" />
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

const siteText = (p: { site_city: string | null; site_province: string | null }) =>
  [p.site_city, p.site_province].filter(Boolean).join(", ");

/**
 * What owners have asked for on the person's projects and is still missing. A Deployer
 * gets a Find workers button per request; an owner sees how their requests are going.
 */
function WorkerRequests({ projectIds, canDeploy }: { projectIds: string[]; canDeploy: (id: string) => boolean }) {
  const key = [...projectIds].sort().join(",");
  const { data, error } = useScreenData(() => loadWorkerRequests(projectIds), [key]);
  if (error) return <Panel title="Worker requests"><Notice tone="error">{`Couldn’t load worker requests. ${error}`}</Notice></Panel>;
  if (!data) return null;
  return (
    <div id="requests" className="k-anchor">
      <Panel icon={UserPlus} title="Worker requests" count={data.reduce((n, r) => n + r.gap, 0)}>
        {data.length === 0 ? (
          <p className="k-helper" style={{ margin: 0 }}>No open requests. Every staffing need on your projects is covered.</p>
        ) : (
          <ul className="k-activity">
            {data.map((r) => (
              <li key={r.requirement_id} className="k-request">
                <div className="k-need-body">
                  <span className="k-need-head">
                    <strong>{r.skill_label}</strong>
                    <span className="k-need-count" aria-hidden="true">{r.headcount - r.gap}/{r.headcount}</span>
                    <span className="sr-only">: {staffingSummary(r)}</span>
                    <NeedPill s={r} />
                  </span>
                  <StaffingBar s={r} />
                  <p className="k-meta">
                    <span><Briefcase size={14} aria-hidden="true" /><Link to={`/projects/${r.project.id}`}>{r.project.name}</Link></span>
                    {siteText(r.project) && <span><MapPin size={14} aria-hidden="true" />{siteText(r.project)}</span>}
                    {r.requested_at && <span><Clock size={14} aria-hidden="true" />Asked {daysAgoText(r.requested_at)}</span>}
                    {r.headcount > r.gap && <StageCounts s={r} />}
                  </p>
                </div>
                {canDeploy(r.project.id) && (
                  <Link className="k-btn k-btn-primary" to={findWorkersLink(r.project, r.skill_id)}
                    aria-label={`Find workers: ${r.skill_label} for ${r.project.name}`}>
                    <Search size={16} aria-hidden="true" />Find workers<ChevronRight size={16} aria-hidden="true" />
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

export function HomePage() {
  const role = useRole();
  const { profile } = useAuth();
  const { data, error } = useScreenData(loadHomeCounts, []);
  const rights = useProjectRights();
  const extras = useExtras();
  const freshDays = useFreshDays();
  const keepsRecords = can.editWorkers(role, extras);
  const certs = useScreenData(async () => (keepsRecords ? loadExpiring() : []), [keepsRecords]);
  const name = profile?.display_name?.trim();

  const ready = data && rights.loaded && (!keepsRecords || certs.data || certs.error);
  const current: HomeData | null = ready ? { c: data, mine: rights.myIds, certs: certs.data, freshDays } : null;
  const todos: TodoItem[] | null = current
    ? TODOS.filter((t) => t.show(role, extras)).flatMap((t) => {
      const n = t.count(current);
      return n > 0 ? [{ key: t.key, icon: t.icon, tone: t.tone, to: t.to, title: t.title(n, current), detail: t.detail(n, current) }] : [];
    })
    : null;

  return (
    <div className="home-shell">
      <section className="k-welcome" aria-labelledby="welcome-title">
        <div className="k-welcome-text">
          <span className="k-welcome-eyebrow">{roleLabel[role]} dashboard</span>
          <h1 id="welcome-title">{name ? `Welcome back, ${name}` : "Welcome back"}</h1>
          <p>{todos === null ? "Checking what needs you today…"
            : todos.length ? `${plural(todos.length, "thing needs", "things need")} your attention today.`
            : "You’re all caught up."}</p>
        </div>
        <Link to="/workers/find" className="k-btn k-welcome-action"><Search size={18} aria-hidden="true" />Find workers</Link>
      </section>
      {error && <div style={{ marginBottom: 20 }}><Notice tone="error">{`Couldn’t load the latest counts. ${error}`}</Notice></div>}

      <NeedsAttention items={todos} role={role} />

      <section aria-labelledby="glance-title" className="k-glance">
        <h2 id="glance-title" className="k-todo-title">At a glance</h2>
        <div className="k-stat-grid">
          {GLANCE[role].map(({ label, to, icon: Icon, value }) => {
            const n = current ? value(current) : null;
            return (
              <Link key={label} to={to} className="k-stat-tile tone-neutral">
                <span className="k-stat-icon" aria-hidden="true"><Icon size={18} /></span>
                <strong>{n ?? "–"}</strong>
                <span>{label}</span>
              </Link>
            );
          })}
        </div>
      </section>

      {data && (
        <div className="k-detail-grid">
          <div className="k-stack" style={{ gap: 24 }}>
            {rights.scoped && rights.loaded && <WorkerRequests projectIds={[...rights.myIds]} canDeploy={rights.canDeploy} />}
            {!rights.scoped && <StaffingGaps gaps={data.gaps} />}
            {keepsRecords && <ExpiringCertifications data={certs.data} error={certs.error} />}
          </div>
          <Panel title="Recent activity" count={data.recent.length}>
            <ActivityList events={data.recent} empty="Nothing has happened yet." />
          </Panel>
        </div>
      )}
    </div>
  );
}
