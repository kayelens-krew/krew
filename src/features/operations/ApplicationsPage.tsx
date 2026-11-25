import { useEffect, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { CircleCheck, FileText, Link2, MessageSquareText, Plus, SearchX } from "lucide-react";
import { PageHeader } from "@/components/kova/PageHeader";
import { Panel } from "@/components/kova/Panel";
import { Notice } from "@/components/kova/Notice";
import { StatusPill } from "@/components/kova/StatusPill";
import { EmptyState } from "@/components/kova/EmptyState";
import { PillTabs } from "@/components/kova/Tabs";
import { useScreenData } from "@/hooks/useScreenData";
import { useRole } from "@/lib/auth";
import { can } from "@/lib/roles";
import { daysAgoText, formatDate } from "@/lib/time";
import { listSkills } from "@/features/workers/api";
import { applicationCounts, applicationStatusLabel, listApplications } from "./api";

type Tab = "review" | "approved" | "rejected" | "all";
// Opens on what still needs a decision; finished ones are a tab away.
const TABS: Tab[] = ["review", "approved", "rejected", "all"];
/** "Came in today", "Waiting 1 day", "Waiting 6 days". */
const waitingText = (iso: string) => { const t = daysAgoText(iso); return t === "today" ? "Came in today" : t === "yesterday" ? "Waiting 1 day" : `Waiting ${t.replace(/ ago$/, "")}`; };
const TAB_LABEL: Record<Tab, string> = { review: "To review", approved: "Approved", rejected: "Rejected", all: "All" };

export function ApplicationsPage() {
  const role = useRole();
  const [params, setParams] = useSearchParams();
  const asked = params.get("status");
  const tab: Tab = TABS.includes(asked as Tab) ? (asked as Tab) : "review";
  const q = params.get("q") ?? "";
  const page = Math.max(0, Number(params.get("page") ?? 0) || 0);
  const [qInput, setQInput] = useState(q);
  const open = params.get("open");

  useEffect(() => {
    const t = setTimeout(() => {
      if (qInput !== q) {
        const n = new URLSearchParams(params);
        if (qInput) n.set("q", qInput); else n.delete("q");
        n.delete("page");
        setParams(n, { replace: true });
      }
    }, 300);
    return () => clearTimeout(t);
  }, [qInput, q, params, setParams]);

  const { data, error, loading, reload } = useScreenData(async () => {
    const [list, counts, skills] = await Promise.all([listApplications(tab, q, page), applicationCounts(), listSkills()]);
    return { ...list, counts, skills };
  }, [tab, q, page]);

  if (open) return <Navigate to={`/applications/${encodeURIComponent(open)}`} replace />;
  const skillLabel = (id: string) => data?.skills.find((s) => s.id === id)?.label ?? "Unknown skill";
  const total = data ? Object.values(data.counts).reduce((a, b) => a + b, 0) : undefined;
  const pages = data ? Math.max(1, Math.ceil(data.total / 25)) : 1;

  return (
    <div className="applications-shell">
      <PageHeader eyebrow="Recruitment" title="Applications" description="Review people who want to join your workforce." back="/"
        actions={can.manageApplications(role) && (<>
          <Link to="/applications/links" className="k-btn k-btn-outline"><Link2 size={18} aria-hidden="true" />Apply links</Link>
          <Link to="/applications/parse" className="k-btn k-btn-outline"><MessageSquareText size={18} aria-hidden="true" />Parse application</Link>
          <Link to="/applications/new" className="k-btn k-btn-primary"><Plus size={18} aria-hidden="true" />Add application</Link>
        </>)} />
      {error && <div style={{ marginBottom: 20 }}><Notice tone="error" action={<button type="button" className="k-btn k-btn-outline" onClick={() => void reload()}>Try again</button>}>{error}</Notice></div>}

      <Panel icon={FileText} title="Applications" count={total} padded={false}
        tools={<PillTabs label="Application status" value={tab}
          onChange={(v) => setParams(v === "review" ? {} : { status: v })}
          tabs={TABS.map((t) => ({ id: t, label: TAB_LABEL[t],
            count: data ? (t === "all" ? total : t === "review" ? data.counts.new + data.counts.under_review : data.counts[t]) : undefined }))} />}
        footer={data && pages > 1 && (
          <div className="k-pager">
            <button type="button" className="k-btn k-btn-outline" disabled={page === 0} onClick={() => { const n = new URLSearchParams(params); n.set("page", String(page - 1)); setParams(n); }}>Previous page</button>
            <span>Page {page + 1} of {pages}</span>
            <button type="button" className="k-btn k-btn-outline" disabled={page + 1 >= pages} onClick={() => { const n = new URLSearchParams(params); n.set("page", String(page + 1)); setParams(n); }}>Next page</button>
          </div>
        )}>
        <div className="k-filters">
          <div className="k-field">
            <label className="k-label" htmlFor="a-q">Name</label>
            <input id="a-q" className="k-input" type="search" value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="Search by name" />
          </div>
        </div>
        {!data && loading && <p className="k-helper" role="status" style={{ padding: 25 }}>Loading…</p>}
        {data && data.rows.length === 0 && (
          q ? <EmptyState icon={SearchX} title="No applications match">Try another name or status.</EmptyState>
          : tab === "review" && total ? <EmptyState icon={CircleCheck} title="Nothing to review">Every application has a decision. New ones will appear here.</EmptyState>
          : tab !== "all" && total ? <EmptyState icon={SearchX} title="No applications here">Try another status.</EmptyState>
            : <EmptyState icon={FileText} title="No applications yet"
                action={can.manageApplications(role) && <Link to="/applications/new" className="k-btn k-btn-outline">Add application</Link>}>
                New applications will appear here for review.
              </EmptyState>
        )}
        {data && data.rows.length > 0 && (
          <div className="k-table-wrap">
            <table className="k-table">
              <thead><tr><th scope="col">Applicant</th><th scope="col">Skills</th><th scope="col">Location</th><th scope="col">Received</th><th scope="col">Status</th></tr></thead>
              <tbody>
                {data.rows.map((a) => (
                  <tr key={a.id}>
                    <td data-label="Applicant">
                      <span>
                        <Link className="k-row-link" to={`/applications/${a.id}`}>{a.full_name}</Link>
                        <span className="k-cell-sub">{a.phone ?? a.email ?? "No contact recorded"}</span>
                      </span>
                    </td>
                    <td data-label="Skills">
                      <span className="k-skills">{a.skill_ids.length ? a.skill_ids.map((s) => <span key={s} className="k-badge">{skillLabel(s)}</span>) : <span className="k-helper">None yet</span>}</span>
                    </td>
                    <td data-label="Location">{[a.city, a.province].filter(Boolean).join(", ") || "Not recorded"}</td>
                    <td data-label="Received"><span>{formatDate(new Date(a.created_at))}{tab === "review" && <span className="k-cell-sub">{waitingText(a.created_at)}</span>}</span></td>
                    <td data-label="Status"><StatusPill status={applicationStatusLabel[a.status]} /></td>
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
