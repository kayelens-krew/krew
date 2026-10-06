import { Link } from "react-router-dom";
import { Panel } from "@/components/kova/Panel";
import { StatusPill } from "@/components/kova/StatusPill";
import { ActivityList } from "@/features/operations/shared";
import {
  BarChart3, Briefcase, CalendarCheck, ClipboardList, FileText, Search, ShieldCheck, Users, type LucideIcon,
} from "lucide-react";
import { PageHeader } from "@/components/kova/PageHeader";
import { Notice } from "@/components/kova/Notice";
import { useScreenData } from "@/hooks/useScreenData";
import { useAuth, useRole } from "@/lib/auth";
import { can, roleLabel, type Role } from "@/lib/roles";
import { loadHomeCounts, type HomeCounts } from "./api";

interface HomeCard {
  to: string;
  icon: LucideIcon;
  title: string;
  show: (r: Role) => boolean;
  count?: (c: HomeCounts) => string | null;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// Order matters: Find workers leads (docs/design.md → Home).
const cards: HomeCard[] = [
  { to: "/find", icon: Search, title: "Find workers", show: () => true,
    count: (c) => c.available == null ? null : `${plural(c.available, "worker")} available` },
  { to: "/workers", icon: Users, title: "Workers", show: () => true,
    count: (c) => c.workers == null ? null
      : [plural(c.workers, "worker"), c.needsConfirmation ? `${c.needsConfirmation} need${c.needsConfirmation === 1 ? "s" : ""} confirmation` : null]
        .filter(Boolean).join(" · ") },
  { to: "/availability", icon: CalendarCheck, title: "Update availability", show: can.editWorkers,
    count: (c) => c.needsConfirmation == null ? null : `${c.needsConfirmation} to confirm` },
  { to: "/applications", icon: FileText, title: "Applications", show: () => true,
    count: (c) => c.pendingApplications == null ? null : `${c.pendingApplications} waiting for review` },
  { to: "/projects", icon: Briefcase, title: "Projects & sites", show: () => true,
    count: (c) => c.openProjects == null ? null
      : [plural(c.openProjects, "open project"), c.staffingGaps ? `${c.staffingGaps} short of workers` : null].filter(Boolean).join(" · ") },
  { to: "/assignments", icon: ClipboardList, title: "Assignments", show: () => true,
    count: (c) => c.activeAssignments == null ? null : `${c.activeAssignments} active` },
  { to: "/reports", icon: BarChart3, title: "Reports", show: () => true },
  { to: "/access", icon: ShieldCheck, title: "User access", show: can.manageAccess,
    count: (c) => c.pendingAccounts ? `${c.pendingAccounts} waiting for access` : null },
];

export function HomePage() {
  const role = useRole();
  const { profile } = useAuth();
  const { data, error } = useScreenData(loadHomeCounts, []);

  return (
    <div className="home-shell">
      <PageHeader
        eyebrow={roleLabel[role]}
        title="Find your next worker"
        description="Find workers by skill, location and availability."
        actions={<Link to="/find" className="k-btn k-btn-primary"><Search size={18} aria-hidden="true" />Find workers</Link>}
      />
      {error && <div style={{ marginBottom: 20 }}><Notice tone="error">{`Couldn’t load the latest counts. ${error}`}</Notice></div>}
      {profile?.display_name && <p className="k-helper" style={{ marginTop: -12, marginBottom: 20 }}>Signed in as {profile.display_name} · <Link to="/profile">Your profile</Link></p>}

      <nav aria-label="Main sections" className="k-card-grid">
        {cards.filter((c) => c.show(role)).map(({ to, icon: Icon, title, count }) => {
          const line = data && count ? count(data) : null;
          return (
            <Link key={to} to={to} className="k-home-card">
              <Icon size={24} aria-hidden="true" />
              <span>
                <span className="k-home-card-title">{title}</span>
                {/* Only real counts. When data is unavailable the line is omitted, never invented. */}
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
