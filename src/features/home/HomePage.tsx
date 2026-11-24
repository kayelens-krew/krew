import { Link } from "react-router-dom";
import {
  Briefcase, CalendarClock, ChevronRight, ClipboardList, Clock, FileText, FolderKanban, MapPin, Search, UserCheck, UserPlus, Users,
  type LucideIcon,
} from "lucide-react";
import { Panel } from "@/components/kova/Panel";
import { Notice } from "@/components/kova/Notice";
import { StatusPill } from "@/components/kova/StatusPill";
import { ActivityList } from "@/features/operations/shared";
import { useScreenData } from "@/hooks/useScreenData";
import { useAuth, useExtras, useRole } from "@/lib/auth";
import { can, roleLabel, type Role } from "@/lib/roles";
import { supabase } from "@/lib/supabase";
import { must } from "@/lib/errors";
import { loadHomeCounts, loadWorkerRequests, type HomeCounts } from "./api";
import { findWorkersLink } from "@/features/operations/findLink";
import { NeedPill, StaffingBar, StageCounts, staffingSummary } from "@/features/operations/Staffing";
import { daysAgoText } from "@/lib/time";
import { useProjectRights } from "@/features/operations/rights";

type Tone = "info" | "success" | "warning" | "error";
/** `mine` holds an owner's or Deployer's projects (empty for other roles). */
interface Stat { label: string; to: string; tone: Tone; value: (c: HomeCounts, mine: Set<string>) => number | null }

const myProjectsShort = (c: HomeCounts, mine: Set<string>) => new Set(c.gaps.filter((g) => mine.has(g.project_id)).map((g) => g.project_id)).size;
/** Workers still to find across the person's projects. */
const myWorkersRequested = (c: HomeCounts, mine: Set<string>) => c.gaps.filter((g) => mine.has(g.project_id)).reduce((n, g) => n + g.gap, 0);

/** Each count gets an icon for what it counts, so the tiles read without the labels. */
const STAT_ICON: Record<string, LucideIcon> = {
  "Workers requested": UserPlus,
  "Applications to review": FileText,
  "Projects short of workers": Briefcase,
  "My projects short of workers": Briefcase,
  "My projects": FolderKanban,
  "Need availability check": CalendarClock,
  "Total workers": Users,
  Workers: Users,
  "Available workers": UserCheck,
  "Active assignments": ClipboardList,
};

// What needs each role today. Only real counts; a tile goes grey at zero, as in KOVA.
const stats: Record<Role, Stat[]> = {
  admin: [
    { label: "Applications to review", to: "/applications", tone: "warning", value: (c) => c.pendingApplications },
    { label: "Projects short of workers", to: "/projects", tone: "error", value: (c) => c.staffingGaps },
    { label: "Need availability check", to: "/workers/availability", tone: "warning", value: (c) => c.needsConfirmation },
    { label: "Total workers", to: "/workers", tone: "info", value: (c) => c.workers },
  ],
  contributor: [
    { label: "Available workers", to: "/workers/find", tone: "success", value: (c) => c.available },
    { label: "Need availability check", to: "/workers/availability", tone: "warning", value: (c) => c.needsConfirmation },
    { label: "Workers", to: "/workers", tone: "info", value: (c) => c.workers },
    { label: "Active assignments", to: "/assignments", tone: "info", value: (c) => c.activeAssignments },
  ],
  owner: [
    { label: "My projects short of workers", to: "/projects", tone: "error", value: myProjectsShort },
    { label: "My projects", to: "/projects", tone: "info", value: (_c, mine) => mine.size },
    { label: "Active assignments", to: "/assignments", tone: "info", value: (c) => c.activeAssignments },
    { label: "Available workers", to: "/workers/find", tone: "success", value: (c) => c.available },
    { label: "Workers", to: "/workers", tone: "info", value: (c) => c.workers },
  ],
  deployer: [
    { label: "Workers requested", to: "/projects", tone: "error", value: myWorkersRequested },
    { label: "My projects short of workers", to: "/projects", tone: "error", value: myProjectsShort },
    { label: "My projects", to: "/projects", tone: "info", value: (_c, mine) => mine.size },
    { label: "Available workers", to: "/workers/find", tone: "success", value: (c) => c.available },
    { label: "Need availability check", to: "/workers", tone: "warning", value: (c) => c.needsConfirmation },
  ],
  viewer: [
    { label: "Available workers", to: "/workers/find", tone: "success", value: (c) => c.available },
    { label: "Need availability check", to: "/workers", tone: "warning", value: (c) => c.needsConfirmation },
    { label: "Projects short of workers", to: "/projects", tone: "error", value: (c) => c.staffingGaps },
    { label: "Active assignments", to: "/assignments", tone: "info", value: (c) => c.activeAssignments },
  ],
};

interface ExpiringCert { worker_id: string; full_name: string; certification: string; expires_on: string; days_left: number }

/** Certifications due within 30 days or expired in the last 30 (migration 0017). */
async function loadExpiring(): Promise<ExpiringCert[]> {
  return must(await supabase!.rpc("expiring_certifications", { p_days: 30 })) as ExpiringCert[];
}

const dueText = (d: number) => d < 0 ? `Expired ${-d} day${d === -1 ? "" : "s"} ago` : d === 0 ? "Expires today"
  : d === 1 ? "Expires tomorrow" : `${d} days left`;

/** For the people who keep worker records: what needs renewing. */
function ExpiringCertifications() {
  const { data, error } = useScreenData(loadExpiring, []);
  if (error) return <Panel title="Certifications expiring"><Notice tone="error">{error}</Notice></Panel>;
  if (!data) return null;
  return (
    <Panel title="Certifications expiring" count={data.length}>
      {data.length === 0 ? (
        <p className="k-helper" style={{ margin: 0 }}>No certification expires in the next 30 days.</p>
      ) : (
        <ul className="k-activity">
          {data.slice(0, 15).map((c) => (
            <li key={`${c.worker_id}-${c.certification}-${c.expires_on}`} className="k-staffing">
              <span><Link to={`/workers/${c.worker_id}`}>{c.full_name}</Link> · {c.certification}</span>
              <StatusPill status={dueText(c.days_left)} tone={c.days_left < 0 ? "error" : c.days_left <= 7 ? "warning" : "info"} />
            </li>
          ))}
          {data.length > 15 && <li className="k-helper">And {data.length - 15} more.</li>}
        </ul>
      )}
    </Panel>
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
  );
}

export function HomePage() {
  const role = useRole();
  const { profile } = useAuth();
  const { data, error } = useScreenData(loadHomeCounts, []);
  const rights = useProjectRights();
  const extras = useExtras();
  const name = profile?.display_name?.trim();
  // Owners and Deployers get their projects' worker requests instead; others see the 20 biggest gaps.
  const gaps = data ? data.gaps.slice(0, 20) : [];

  return (
    <div className="home-shell">
      <section className="k-welcome" aria-labelledby="welcome-title">
        <div className="k-welcome-text">
          <span className="k-welcome-eyebrow">{roleLabel[role]} dashboard</span>
          <h1 id="welcome-title">{name ? `Welcome back, ${name}` : "Welcome back"}</h1>
          <p>Here’s what needs you today.</p>
        </div>
        <Link to="/workers/find" className="k-btn k-welcome-action"><Search size={18} aria-hidden="true" />Find workers</Link>
      </section>
      {error && <div style={{ marginBottom: 20 }}><Notice tone="error">{`Couldn’t load the latest counts. ${error}`}</Notice></div>}

      <div className="k-stat-grid">
        {stats[role].map(({ label, to, tone, value }) => {
          const n = data && rights.loaded ? value(data, rights.myIds) : null;
          const Icon = STAT_ICON[label] ?? Users;
          return (
            <Link key={label} to={to} className={`k-stat-tile tone-${n ? tone : "neutral"}`}>
              <span className="k-stat-icon" aria-hidden="true"><Icon size={18} /></span>
              <strong>{n ?? "–"}</strong>
              <span>{label}</span>
            </Link>
          );
        })}
      </div>

      {data && (
        <div className="k-detail-grid">
          {rights.scoped && rights.loaded && <WorkerRequests projectIds={[...rights.myIds]} canDeploy={rights.canDeploy} />}
          <Panel title="Recent activity" count={data.recent.length}>
            <ActivityList events={data.recent} empty="Nothing has happened yet." />
          </Panel>
          {!rights.scoped && <Panel title="Staffing gaps" count={gaps.length}>
            {gaps.length === 0 ? (
              <p className="k-helper" style={{ margin: 0 }}>No open project is short of workers.</p>
            ) : (
              <ul className="k-activity">
                {gaps.map((g) => (
                  <li key={g.requirement_id} className="k-staffing">
                    <span><Link to={`/projects/${g.project_id}`}>{g.project_name}</Link> · {g.skill_label}</span>
                    <StatusPill status={`${g.gap} short`} tone="error" />
                  </li>
                ))}
              </ul>
            )}
          </Panel>}
          {can.editWorkers(role, extras) && <ExpiringCertifications />}
        </div>
      )}
    </div>
  );
}
