import { useState } from "react";
import { Link } from "react-router-dom";
import { BarChart3, Download, FileText, History, ListChecks, Printer, Users } from "lucide-react";
import { PageHeader } from "@/components/kova/PageHeader";
import { Panel } from "@/components/kova/Panel";
import { Notice } from "@/components/kova/Notice";
import { useScreenData } from "@/hooks/useScreenData";
import { useRole } from "@/lib/auth";
import { downloadCsv, toCsv } from "@/lib/csv";
import { friendlyError, must } from "@/lib/errors";
import { can } from "@/lib/roles";
import { supabase } from "@/lib/supabase";
import { formatDateTime, manilaDate } from "@/lib/time";
import { ActivityList } from "@/features/operations/shared";
import type { EventLite } from "@/features/operations/api";

interface Summary {
  generated_at: string;
  fresh_days: number;
  workforce: Record<"total" | "available_confirmed" | "needs_confirmation" | "unavailable" | "inactive" | "archived" | "reserved" | "with_contact" | "with_location", number>;
  skills: { label: string; workers: number; available_confirmed: number; needs_confirmation: number }[];
  applications: Record<"new" | "under_review" | "approved" | "rejected" | "received_30d" | "decided_30d", number>;
  staffing: { id: string; name: string; site_city: string | null; site_province: string | null; headcount: number; proposed: number; confirmed: number; deployed: number; gap: number }[];
  assignments_90d: Record<"proposed" | "deployed" | "completed" | "cancelled" | "dismissed", number>;
}

async function loadReports() {
  if (!supabase) throw new Error("Supabase is not configured");
  const [summary, history] = await Promise.all([
    supabase.rpc("report_summary"),
    supabase.from("events").select("id, occurred_at, actor_name, action, summary, details")
      .in("action", ["assignment.deployed", "assignment.completed", "assignment.dismissed", "assignment.cancelled"])
      .order("occurred_at", { ascending: false }).limit(50),
  ]);
  return { summary: must(summary) as Summary, history: must(history) as EventLite[] };
}

const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "—");

export function ReportsPage() {
  const role = useRole();
  const { data, error, loading, reload } = useScreenData(loadReports, []);
  const [exporting, setExporting] = useState(false);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [exportMsg, setExportMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const exportCsv = async () => {
    setExporting(true);
    setExportMsg(null);
    try {
      const rows = must(await supabase!.rpc("export_workers", { p_include_archived: includeArchived })) as Record<string, unknown>[];
      const cols: [string, string][] = [
        ["full_name", "Name"], ["phone", "Phone"], ["email", "Email"], ["city", "City"], ["province", "Province"],
        ["skills", "Skills"], ["primary_skill", "Primary skill"], ["experience_years", "Experience (years)"],
        ["willing_to_travel", "Willing to travel"], ["availability", "Availability"], ["available_from", "Available from"],
        ["availability_confirmed_at", "Availability confirmed"], ["needs_confirmation", "Needs confirmation"],
        ["current_assignment", "Current assignment"], ["daily_rate", "Expected daily rate"], ["has_own_tools", "Own tools / PPE"],
        ["languages", "Languages"], ["certifications", "Certifications"],
        ["emergency_contact_name", "Emergency contact"], ["emergency_contact_phone", "Emergency contact phone"],
        ["archived", "Archived"], ["added_at", "Added"],
      ];
      downloadCsv(`kayelens-workers-${manilaDate()}.csv`, toCsv(cols.map((c) => c[1]), rows.map((r) => cols.map(([k]) => r[k]))));
      setExportMsg({ tone: "success", text: `Exported ${rows.length} worker${rows.length === 1 ? "" : "s"}. The file contains personal contact details — store it securely and don’t commit it anywhere.` });
    } catch (e) {
      setExportMsg({ tone: "error", text: friendlyError(e) });
    } finally {
      setExporting(false);
    }
  };

  const s = data?.summary;
  return (
    <div className="reports-shell">
      <PageHeader eyebrow="Insights" title="Workforce reports" description="Review your workforce and staffing." back="/"
        actions={<button type="button" className="k-btn k-btn-outline" onClick={() => window.print()}><Printer size={18} aria-hidden="true" />Print</button>} />
      <div className="k-stack" style={{ marginBottom: 20 }}>
        {error && <Notice tone="error" action={<button type="button" className="k-btn k-btn-outline" onClick={() => void reload()}>Try again</button>}>{data ? `Couldn’t refresh. Showing older figures. ${error}` : error}</Notice>}
        {s && <p className="k-helper" style={{ margin: 0 }}>Figures from current records as of {formatDateTime(s.generated_at)}. “Available” means confirmed in the last {s.fresh_days} days and not assigned. No projections or estimates.</p>}
      </div>
      {!data && loading && <p className="k-helper" role="status">Loading…</p>}
      {s && (
        <div className="k-stack" style={{ gap: 24 }}>
          {can.export(role) && (
            <Panel icon={Download} title="Export workers">
              <div className="k-stack">
                {exportMsg && <Notice tone={exportMsg.tone} onDismiss={exportMsg.tone === "success" ? () => setExportMsg(null) : undefined}>{exportMsg.text}</Notice>}
                <label className="k-check"><input type="checkbox" checked={includeArchived} onChange={(e) => setIncludeArchived(e.target.checked)} />Include archived workers</label>
                <div><button type="button" className="k-btn k-btn-primary" disabled={exporting} onClick={() => void exportCsv()}>{exporting ? "Exporting…" : "Export CSV"}</button></div>
              </div>
            </Panel>
          )}

          <Panel icon={Users} title="Workforce">
            <dl className="k-dl k-stats">
              <div><dt>Current workers</dt><dd>{s.workforce.total}</dd></div>
              <div><dt>Available and confirmed</dt><dd>{s.workforce.available_confirmed}</dd></div>
              <div><dt>Need availability check</dt><dd>{s.workforce.needs_confirmation}</dd></div>
              <div><dt>Assigned now</dt><dd>{s.workforce.reserved}</dd></div>
              <div><dt>Unavailable</dt><dd>{s.workforce.unavailable}</dd></div>
              <div><dt>Inactive</dt><dd>{s.workforce.inactive}</dd></div>
              <div><dt>With phone or email</dt><dd>{s.workforce.with_contact} ({pct(s.workforce.with_contact, s.workforce.total)})</dd></div>
              <div><dt>With a location</dt><dd>{s.workforce.with_location} ({pct(s.workforce.with_location, s.workforce.total)})</dd></div>
              <div><dt>Archived</dt><dd>{s.workforce.archived}</dd></div>
            </dl>
          </Panel>

          <Panel icon={BarChart3} title="Skills" count={s.skills.filter((x) => x.workers > 0).length} padded={false}>
            <div className="k-table-wrap">
              <table className="k-table">
                <thead><tr><th scope="col">Skill</th><th scope="col">Workers</th><th scope="col">Available and confirmed</th><th scope="col">Need availability check</th></tr></thead>
                <tbody>
                  {s.skills.map((k) => (
                    <tr key={k.label}>
                      <td data-label="Skill">{k.label}</td><td data-label="Workers">{k.workers}</td>
                      <td data-label="Available and confirmed">{k.available_confirmed}</td><td data-label="Need availability check">{k.needs_confirmation}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel icon={FileText} title="Recruitment pipeline">
            <dl className="k-dl k-stats">
              <div><dt>New</dt><dd>{s.applications.new}</dd></div>
              <div><dt>Under review</dt><dd>{s.applications.under_review}</dd></div>
              <div><dt>Approved</dt><dd>{s.applications.approved}</dd></div>
              <div><dt>Rejected</dt><dd>{s.applications.rejected}</dd></div>
              <div><dt>Received, last 30 days</dt><dd>{s.applications.received_30d}</dd></div>
              <div><dt>Decided, last 30 days</dt><dd>{s.applications.decided_30d}</dd></div>
            </dl>
          </Panel>

          <Panel icon={ListChecks} title="Staffing by project" count={s.staffing.length} padded={false}>
            {s.staffing.length === 0 ? <p className="k-helper" style={{ padding: 25, margin: 0 }}>No open projects.</p> : (
              <div className="k-table-wrap">
                <table className="k-table">
                  <thead><tr><th scope="col">Project</th><th scope="col">Needed</th><th scope="col">Deployed</th><th scope="col">Confirmed</th><th scope="col">Proposed</th><th scope="col">Still short</th></tr></thead>
                  <tbody>
                    {s.staffing.map((p) => (
                      <tr key={p.id}>
                        <td data-label="Project"><span><Link className="k-row-link" to={`/projects/${p.id}`}>{p.name}</Link><span className="k-cell-sub">{[p.site_city, p.site_province].filter(Boolean).join(", ")}</span></span></td>
                        <td data-label="Needed">{p.headcount}</td><td data-label="Deployed">{p.deployed}</td><td data-label="Confirmed">{p.confirmed}</td>
                        <td data-label="Proposed">{p.proposed}</td><td data-label="Still short">{p.gap}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <Panel icon={History} title="Deployments and dismissals" footer={`Last 90 days: ${s.assignments_90d.proposed} proposed · ${s.assignments_90d.deployed} deployed · ${s.assignments_90d.completed} completed · ${s.assignments_90d.cancelled} cancelled · ${s.assignments_90d.dismissed} dismissed`}>
            <ActivityList events={data.history} empty="No deployments, completions, cancellations or dismissals yet." />
          </Panel>
        </div>
      )}
    </div>
  );
}
