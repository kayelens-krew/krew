import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { MessageSquareText, Plus, SearchX, Users } from "lucide-react";
import { PageHeader } from "@/components/kova/PageHeader";
import { Panel } from "@/components/kova/Panel";
import { Notice } from "@/components/kova/Notice";
import { StatusPill } from "@/components/kova/StatusPill";
import { EmptyState } from "@/components/kova/EmptyState";
import { useScreenData } from "@/hooks/useScreenData";
import { useFreshDays } from "@/hooks/useSettings";
import { useRole } from "@/lib/auth";
import { availabilityView } from "@/lib/availability";
import { can } from "@/lib/roles";
import { CITIES, PROVINCES } from "@/lib/places";
import { listSkills, listWorkers, PAGE_SIZE, placeText, type DirectoryFilters } from "./api";
import { SkillBadges } from "./SkillBadges";

const STATUS_OPTIONS: { value: DirectoryFilters["status"]; label: string }[] = [
  { value: "", label: "All current workers" },
  { value: "available", label: "Available" },
  { value: "needs_confirmation", label: "Needs confirmation" },
  { value: "unavailable", label: "Unavailable" },
  { value: "inactive", label: "Inactive" },
  { value: "archived", label: "Archived" },
];

export function WorkersPage() {
  const role = useRole();
  const freshDays = useFreshDays();
  const [params, setParams] = useSearchParams();
  const open = params.get("open");

  const filters: DirectoryFilters = {
    q: params.get("q") ?? "",
    skill: params.get("skill") ?? "",
    province: params.get("province") ?? "",
    city: params.get("city") ?? "",
    status: (params.get("status") ?? "") as DirectoryFilters["status"],
    page: Math.max(0, Number(params.get("page") ?? 0) || 0),
  };

  // Debounce name typing so each keystroke doesn't hit the database.
  const [qInput, setQInput] = useState(filters.q);
  useEffect(() => {
    const t = setTimeout(() => {
      if (qInput !== filters.q) update({ q: qInput });
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qInput]);

  const update = (patch: Partial<Record<keyof DirectoryFilters, string>>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!("page" in patch)) next.delete("page");
    setParams(next, { replace: true });
  };

  const key = JSON.stringify(filters);
  const { data, error, loading, reload } = useScreenData(async () => {
    const [skills, page] = await Promise.all([listSkills(), listWorkers(filters)]);
    return { skills, ...page };
  }, [key]);

  const filtered = Boolean(filters.q || filters.skill || filters.province || filters.city || filters.status);
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const skills = useMemo(() => data?.skills ?? [], [data]);

  if (open) return <Navigate to={`/workers/${encodeURIComponent(open)}`} replace />;

  return (
    <div className="worker-directory">
      <PageHeader
        eyebrow="Workers"
        title="Workers"
        description="Keep your worker information up to date."
        back="/"
        actions={can.editWorkers(role) && (<>
          {can.export(role) && <Link to="/reports" className="k-btn k-btn-outline">Export CSV</Link>}
          <Link to="/workers/parse" className="k-btn k-btn-outline"><MessageSquareText size={18} aria-hidden="true" />Parse a message</Link>
          <Link to="/workers/new" className="k-btn k-btn-primary"><Plus size={18} aria-hidden="true" />Add worker</Link>
        </>)}
      />

      {error && (
        <div style={{ marginBottom: 20 }}>
          <Notice tone="error" action={<button type="button" className="k-btn k-btn-outline" onClick={() => void reload()}>Try again</button>}>
            {data ? `Couldn’t refresh the list. Showing older data. ${error}` : error}
          </Notice>
        </div>
      )}

      <Panel icon={Users} title="Worker directory" count={data?.total} padded={false}
        footer={data && `Page ${filters.page + 1} of ${pages} · ${data.total} worker${data.total === 1 ? "" : "s"}`}>
        <div className="k-filters" role="search">
          <div className="k-field">
            <label className="k-label" htmlFor="f-q">Name</label>
            <input id="f-q" className="k-input" type="search" value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="Search by name" />
          </div>
          <div className="k-field">
            <label className="k-label" htmlFor="f-skill">Skill</label>
            <select id="f-skill" className="k-select" value={filters.skill} onChange={(e) => update({ skill: e.target.value })}>
              <option value="">Any skill</option>
              {skills.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </div>
          <div className="k-field">
            <label className="k-label" htmlFor="f-province">Province</label>
            <input id="f-province" className="k-input" list="dl-provinces" value={filters.province}
              onChange={(e) => update({ province: e.target.value })} />
          </div>
          <div className="k-field">
            <label className="k-label" htmlFor="f-city">City or town</label>
            <input id="f-city" className="k-input" list="dl-cities" value={filters.city}
              onChange={(e) => update({ city: e.target.value })} />
          </div>
          <div className="k-field">
            <label className="k-label" htmlFor="f-status">Status</label>
            <select id="f-status" className="k-select" value={filters.status} onChange={(e) => update({ status: e.target.value })}>
              {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
        </div>
        <datalist id="dl-provinces">{PROVINCES.map((p) => <option key={p} value={p} />)}</datalist>
        <datalist id="dl-cities">{CITIES.map((c) => <option key={c} value={c} />)}</datalist>

        {!data && loading && <p className="k-helper" role="status" style={{ padding: 25 }}>Loading…</p>}

        {data && data.rows.length === 0 && (
          filtered ? (
            <EmptyState icon={SearchX} title="No workers match these filters"
              action={<button type="button" className="k-btn k-btn-outline" onClick={() => { setQInput(""); setParams({}, { replace: true }); }}>Clear filters</button>}>
              Try another skill or widen the location.
            </EmptyState>
          ) : (
            <EmptyState icon={Users} title="No workers yet"
              action={can.editWorkers(role) && <Link to="/workers/new" className="k-btn k-btn-outline">Add worker</Link>}>
              {can.editWorkers(role) ? "Add your first worker to start building the directory." : "Workers will appear here once they’re added."}
            </EmptyState>
          )
        )}

        {data && data.rows.length > 0 && (
          <div className="k-table-wrap">
            <table className="k-table">
              <thead>
                <tr><th scope="col">Name</th><th scope="col">Skills</th><th scope="col">Location</th><th scope="col">Experience</th><th scope="col">Availability</th></tr>
              </thead>
              <tbody>
                {data.rows.map((w) => {
                  const a = availabilityView(w, freshDays);
                  return (
                    <tr key={w.id}>
                      <td data-label="Name">
                        <span>
                          <Link className="k-row-link" to={`/workers/${w.id}`}>{w.full_name}</Link>
                          <span className="k-cell-sub">{w.phone ?? w.email ?? "No contact recorded"}</span>
                        </span>
                      </td>
                      <td data-label="Skills"><SkillBadges skills={w.skills} /></td>
                      <td data-label="Location">{placeText(w)}</td>
                      <td data-label="Experience">{w.experience_years != null ? `${w.experience_years} ${Number(w.experience_years) === 1 ? "yr" : "yrs"}` : "—"}</td>
                      <td data-label="Availability">
                        {w.active_assignment ? (
                          <span>
                            <StatusPill status={w.active_assignment.status === "deployed" ? "Deployed" : w.active_assignment.status === "confirmed" ? "Confirmed" : "Proposed"} />
                            <span className="k-cell-sub">{w.active_assignment.project_name}</span>
                          </span>
                        ) : (
                          <span><StatusPill status={a.label} tone={a.tone} /><span className="k-cell-sub">{a.detail}</span></span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {data && pages > 1 && (
          <div className="k-pager" style={{ padding: "16px 25px", borderTop: "1px solid var(--border)" }}>
            <button type="button" className="k-btn k-btn-outline" disabled={filters.page === 0}
              onClick={() => update({ page: String(filters.page - 1) })}>Previous page</button>
            <span className="k-helper">Page {filters.page + 1} of {pages}</span>
            <button type="button" className="k-btn k-btn-outline" disabled={filters.page + 1 >= pages}
              onClick={() => update({ page: String(filters.page + 1) })}>Next page</button>
          </div>
        )}
      </Panel>
    </div>
  );
}
