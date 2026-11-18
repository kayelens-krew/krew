import { Link } from "react-router-dom";
import { CircleAlert, CircleCheck, Info, Search, TriangleAlert } from "lucide-react";
import { Panel } from "@/components/kova/Panel";
import { Notice } from "@/components/kova/Notice";
import { StatusPill } from "@/components/kova/StatusPill";
import { ActivityList } from "@/features/operations/shared";
import { useScreenData } from "@/hooks/useScreenData";
import { useAuth, useExtras, useRole } from "@/lib/auth";
import { can, roleLabel, type Role } from "@/lib/roles";
import { supabase } from "@/lib/supabase";
import { must } from "@/lib/errors";
import { loadHomeCounts, type HomeCounts } from "./api";
import { useProjectRights } from "@/features/operations/rights";

type Tone = "info" | "success" | "warning" | "error";
/** `mine` holds an owner's or Deployer's projects (empty for other roles). */
interface Stat { label: string; to: string; tone: Tone; value: (c: HomeCounts, mine: Set<string>) => number | null }

const myProjectsShort = (c: HomeCounts, mine: Set<string>) => new Set(c.gaps.filter((g) => mine.has(g.project_id)).map((g) => g.project_id)).size;

const TONE_ICON = { info: Info, success: CircleCheck, warning: TriangleAlert, error: CircleAlert };

// What needs each role today. Only real counts; a tile goes grey at zero, as in KOVA.
const stats: Record<Role, Stat[]> = {
  admin: [
    { label: "Applications to review", to: "/applications", tone: "warning", value: (c) => c.pendingApplications },
    { label: "Projects short of workers", to: "/projects", tone: "error", value: (c) => c.staffingGaps },
    { label: "Need availability check", to: "/availability", tone: "warning", value: (c) => c.needsConfirmation },
    { label: "Total workers", to: "/workers", tone: "info", value: (c) => c.workers },
  ],
  contributor: [
    { label: "Available workers", to: "/find", tone: "success", value: (c) => c.available },
    { label: "Need availability check", to: "/availability", tone: "warning", value: (c) => c.needsConfirmation },
    { label: "Workers", to: "/workers", tone: "info", value: (c) => c.workers },
    { label: "Active assignments", to: "/assignments", tone: "info", value: (c) => c.activeAssignments },
  ],
  owner: [
    { label: "My projects short of workers", to: "/projects", tone: "error", value: myProjectsShort },
    { label: "My projects", to: "/projects", tone: "info", value: (_c, mine) => mine.size },
    { label: "Active assignments", to: "/assignments", tone: "info", value: (c) => c.activeAssignments },
    { label: "Available workers", to: "/find", tone: "success", value: (c) => c.available },
    { label: "Workers", to: "/workers", tone: "info", value: (c) => c.workers },
  ],
  deployer: [
    { label: "My projects short of workers", to: "/projects", tone: "error", value: myProjectsShort },
    { label: "My projects", to: "/projects", tone: "info", value: (_c, mine) => mine.size },
    { label: "Available workers", to: "/find", tone: "success", value: (c) => c.available },
    { label: "Need availability check", to: "/workers", tone: "warning", value: (c) => c.needsConfirmation },
  ],
  viewer: [
    { label: "Available workers", to: "/find", tone: "success", value: (c) => c.available },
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

const todayText = () => new Intl.DateTimeFormat("en-US", {
  weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "Asia/Manila",
}).format(new Date());

export function HomePage() {
  const role = useRole();
  const { profile } = useAuth();
  const { data, error } = useScreenData(loadHomeCounts, []);
  const rights = useProjectRights();
  const extras = useExtras();
  const name = profile?.display_name?.trim();
  // Owners and Deployers see only their own projects' gaps; others see the 20 biggest.
  const gaps = data ? (rights.scoped ? data.gaps.filter((g) => rights.myIds.has(g.project_id)) : data.gaps).slice(0, 20) : [];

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
          const n = data && rights.loaded ? value(data, rights.myIds) : null;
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

      {data && (
        <div className="k-detail-grid">
          <Panel title="Recent activity" count={data.recent.length}>
            <ActivityList events={data.recent} empty="Nothing has happened yet." />
          </Panel>
          <Panel title={rights.scoped ? "Gaps on my projects" : "Staffing gaps"} count={gaps.length}>
            {gaps.length === 0 ? (
              <p className="k-helper" style={{ margin: 0 }}>
                {rights.scoped ? "None of your projects is short of workers." : "No open project is short of workers."}
              </p>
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
          </Panel>
          {can.editWorkers(role, extras) && <ExpiringCertifications />}
        </div>
      )}
    </div>
  );
}
