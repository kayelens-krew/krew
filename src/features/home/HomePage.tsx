import { Link } from "react-router-dom";
import { CircleAlert, CircleCheck, Info, Search, TriangleAlert } from "lucide-react";
import { Panel } from "@/components/kova/Panel";
import { Notice } from "@/components/kova/Notice";
import { StatusPill } from "@/components/kova/StatusPill";
import { ActivityList } from "@/features/operations/shared";
import { navItems } from "@/app/navItems";
import { useScreenData } from "@/hooks/useScreenData";
import { useAuth, useRole } from "@/lib/auth";
import { roleLabel, type Role } from "@/lib/roles";
import { loadHomeCounts, type HomeCounts } from "./api";

type Tone = "info" | "success" | "warning" | "error";
interface Stat { label: string; to: string; tone: Tone; value: (c: HomeCounts) => number | null }

const TONE_ICON = { info: Info, success: CircleCheck, warning: TriangleAlert, error: CircleAlert };

// What needs each role today. Only real counts; a tile goes grey at zero, as in KOVA.
const stats: Record<Role, Stat[]> = {
  admin: [
    { label: "Applications to review", to: "/applications", tone: "warning", value: (c) => c.pendingApplications },
    { label: "Projects short of workers", to: "/projects", tone: "error", value: (c) => c.staffingGaps },
    { label: "Need availability check", to: "/availability", tone: "warning", value: (c) => c.needsConfirmation },
    { label: "Accounts without access", to: "/access", tone: "info", value: (c) => c.pendingAccounts },
  ],
  contributor: [
    { label: "Available workers", to: "/find", tone: "success", value: (c) => c.available },
    { label: "Need availability check", to: "/availability", tone: "warning", value: (c) => c.needsConfirmation },
    { label: "Workers", to: "/workers", tone: "info", value: (c) => c.workers },
    { label: "Active assignments", to: "/assignments", tone: "info", value: (c) => c.activeAssignments },
  ],
  viewer: [
    { label: "Available workers", to: "/find", tone: "success", value: (c) => c.available },
    { label: "Need availability check", to: "/workers", tone: "warning", value: (c) => c.needsConfirmation },
    { label: "Projects short of workers", to: "/projects", tone: "error", value: (c) => c.staffingGaps },
    { label: "Active assignments", to: "/assignments", tone: "info", value: (c) => c.activeAssignments },
  ],
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// The line under each Quick action. Only real counts; omitted when unknown, never invented.
const cardLine: Record<string, (c: HomeCounts) => string | null> = {
  "/find": (c) => c.available == null ? null : `${plural(c.available, "worker")} available`,
  "/workers": (c) => c.workers == null ? null
    : [plural(c.workers, "worker"), c.needsConfirmation ? `${c.needsConfirmation} need${c.needsConfirmation === 1 ? "s" : ""} confirmation` : null]
      .filter(Boolean).join(" · "),
  "/availability": (c) => c.needsConfirmation == null ? null : `${c.needsConfirmation} to confirm`,
  "/applications": (c) => c.pendingApplications == null ? null : `${c.pendingApplications} waiting for review`,
  "/projects": (c) => c.openProjects == null ? null
    : [plural(c.openProjects, "open project"), c.staffingGaps ? `${c.staffingGaps} short of workers` : null].filter(Boolean).join(" · "),
  "/assignments": (c) => c.activeAssignments == null ? null : `${c.activeAssignments} active`,
  "/access": (c) => c.pendingAccounts ? `${c.pendingAccounts} without access` : null,
};

const todayText = () => new Intl.DateTimeFormat("en-US", {
  weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "Asia/Manila",
}).format(new Date());

export function HomePage() {
  const role = useRole();
  const { profile } = useAuth();
  const { data, error } = useScreenData(loadHomeCounts, []);
  const name = profile?.display_name?.trim();

  return (
    <div className="home-shell">
      <section className="k-welcome" aria-labelledby="welcome-title">
        <div className="k-welcome-text">
          <span className="k-welcome-eyebrow">{roleLabel[role]} dashboard</span>
          <h1 id="welcome-title">{name ? `Welcome back, ${name}` : "Welcome back"}</h1>
          <p>{todayText()} · Here’s what needs you today.</p>
        </div>
        <Link to="/find" className="k-btn k-welcome-action"><Search size={18} aria-hidden="true" />Find workers</Link>
      </section>
      {error && <div style={{ marginBottom: 20 }}><Notice tone="error">{`Couldn’t load the latest counts. ${error}`}</Notice></div>}

      <div className="k-stat-grid">
        {stats[role].map(({ label, to, tone, value }) => {
          const n = data ? value(data) : null;
          const Icon = TONE_ICON[tone];
          return (
            <Link key={label} to={to} className={`k-stat-tile tone-${n ? tone : "neutral"}`}>
              <span className="k-stat-icon" aria-hidden="true"><Icon size={18} /></span>
              <strong>{n ?? "–"}</strong>
              <span>{label}</span>
            </Link>
          );
        })}
      </div>

      <h2 className="k-section-title">Quick actions</h2>
      <nav aria-label="Main sections" className="k-card-grid">
        {navItems.filter((i) => i.to !== "/" && i.show(role)).map(({ to, icon: Icon, label }) => {
          const line = data && cardLine[to] ? cardLine[to](data) : null;
          return (
            <Link key={to} to={to} className="k-home-card">
              <Icon size={24} aria-hidden="true" />
              <span>
                <span className="k-home-card-title">{label}</span>
                {line && <span className="k-home-card-count">{line}</span>}
              </span>
            </Link>
          );
        })}
      </nav>

      {data && (
        <div className="k-detail-grid" style={{ marginTop: 28 }}>
          <Panel title="Recent activity" count={data.recent.length}>
            <ActivityList events={data.recent} empty="Nothing has happened yet." />
          </Panel>
          <Panel title="Staffing gaps" count={data.gaps.length}>
            {data.gaps.length === 0 ? <p className="k-helper" style={{ margin: 0 }}>No open project is short of workers.</p> : (
              <ul className="k-activity">
                {data.gaps.map((g) => (
                  <li key={g.requirement_id} className="k-staffing">
                    <span><Link to={`/projects/${g.project_id}`}>{g.project_name}</Link> · {g.skill_label}</span>
                    <StatusPill status={`${g.gap} short`} tone="error" />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
