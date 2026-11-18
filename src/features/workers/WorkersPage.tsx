import { useEffect, useMemo, useState, type InputHTMLAttributes } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { FileUp, MessageSquareText, Plus, SearchX, Users, X } from "lucide-react";
import { PageHeader } from "@/components/kova/PageHeader";
import { Panel } from "@/components/kova/Panel";
import { Notice } from "@/components/kova/Notice";
import { StatusPill } from "@/components/kova/StatusPill";
import { EmptyState } from "@/components/kova/EmptyState";
import { useScreenData } from "@/hooks/useScreenData";
import { useFreshDays } from "@/hooks/useSettings";
import { useExtras, useRole } from "@/lib/auth";
import { availabilityView } from "@/lib/availability";
import { can } from "@/lib/roles";
import { ProvinceCityFields } from "@/components/ProvinceCityFields";
import { COMMON_LANGUAGES, listSkills, listWorkers, PAGE_SIZE, placeText, type DirectoryFilters, type DirectorySort } from "./api";
import { SkillBadges } from "./SkillBadges";
import { useWorkerPhotos } from "./photos";
import { WorkerAvatar } from "@/components/kova/WorkerAvatar";

const STATUS_OPTIONS: { value: DirectoryFilters["status"]; label: string }[] = [
  { value: "", label: "All current workers" },
  { value: "available", label: "Available" },
  { value: "needs_confirmation", label: "Needs confirmation" },
  { value: "unavailable", label: "Unavailable" },
  { value: "inactive", label: "Inactive" },
  { value: "archived", label: "Archived" },
];

const SORT_OPTIONS: { value: DirectorySort; label: string }[] = [
  { value: "", label: "Name" },
  { value: "experience", label: "Most experience" },
  { value: "confirmed", label: "Recently confirmed" },
  { value: "rate", label: "Lowest daily rate" },
];

// Filters kept under "More filters"; used to count how many are active.
const MORE_KEYS = ["exp", "by", "assigned", "rate", "cert", "lang", "travel", "contact", "tools"] as const;

/** Text filter that updates the URL after typing pauses, so each keystroke doesn't query. */
function DebouncedInput({ value, onCommit, ...props }: { value: string; onCommit: (v: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  useEffect(() => {
    const t = setTimeout(() => { if (text !== value) onCommit(text); }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  return <input {...props} value={text} onChange={(e) => setText(e.target.value)} />;
}

export function WorkersPage() {
  const role = useRole();
  const extras = useExtras();
  const freshDays = useFreshDays();
  const [params, setParams] = useSearchParams();
  const open = params.get("open");

  const filters: DirectoryFilters = {
    q: params.get("q") ?? "",
    skill: params.get("skill") ?? "",
    province: params.get("province") ?? "",
    city: params.get("city") ?? "",
    areas: params.get("areas") ?? "",
    status: (params.get("status") ?? "") as DirectoryFilters["status"],
    exp: params.get("exp") ?? "",
    travel: params.get("travel") ?? "",
    by: params.get("by") ?? "",
    contact: params.get("contact") ?? "",
    assigned: (params.get("assigned") ?? "") as DirectoryFilters["assigned"],
    rate: params.get("rate") ?? "",
    tools: params.get("tools") ?? "",
    cert: params.get("cert") ?? "",
    lang: params.get("lang") ?? "",
    sort: (params.get("sort") ?? "") as DirectorySort,
    page: Math.max(0, Number(params.get("page") ?? 0) || 0),
  };
  const selectedSkills = filters.skill.split(",").filter(Boolean);
  const moreCount = MORE_KEYS.filter((k) => filters[k]).length;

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
  const photos = useWorkerPhotos(data?.rows.map((w) => w.id) ?? []);

  const filtered = Boolean(filters.q || filters.skill || filters.province || filters.city || filters.status || moreCount);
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
        actions={can.editWorkers(role, extras) && (<>
          {can.export(role) && <Link to="/reports" className="k-btn k-btn-outline">Export CSV</Link>}
          <Link to="/workers/import" className="k-btn k-btn-outline"><FileUp size={18} aria-hidden="true" />Import</Link>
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
            <label className="k-label" htmlFor="f-skill">{selectedSkills.length ? "Add another skill" : "Skill"}</label>
            <select id="f-skill" className="k-select" value=""
              onChange={(e) => e.target.value && update({ skill: [...selectedSkills, e.target.value].join(",") })}>
              <option value="">{selectedSkills.length ? "Choose a skill" : "Any skill"}</option>
              {skills.filter((s) => !selectedSkills.includes(s.id)).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </div>
          <ProvinceCityFields
            province={filters.province}
            city={filters.city}
            onChange={(place) => update({ ...place, ...(place.province ? {} : { areas: "" }) })}
            provinceId="f-province"
            cityId="f-city"
            provincePlaceholder="Any province"
            layoutClassName="k-location-fields"
          />
          <div className="k-field">
            <label className="k-label" htmlFor="f-status">Status</label>
            <select id="f-status" className="k-select" value={filters.status} onChange={(e) => update({ status: e.target.value })}>
              {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div className="k-field">
            <label className="k-label" htmlFor="f-sort">Sort by</label>
            <select id="f-sort" className="k-select" value={filters.sort} onChange={(e) => update({ sort: e.target.value })}>
              {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          {(selectedSkills.length > 0 || filters.province) && (
            <div className="k-span-all k-filter-extras">
              {selectedSkills.length > 0 && (
                <div className="k-skill-pick" role="group" aria-label="Selected skills (workers must have all)">
                  {selectedSkills.map((id) => (
                    <button key={id} type="button" className="k-skill-chip" aria-pressed="true"
                      onClick={() => update({ skill: selectedSkills.filter((x) => x !== id).join(",") })}>
                      {skills.find((s) => s.id === id)?.label ?? "Skill"} <X size={14} aria-label="remove" />
                    </button>
                  ))}
                </div>
              )}
              {filters.province && (
                <label className="k-check">
                  <input type="checkbox" checked={Boolean(filters.areas)} onChange={(e) => update({ areas: e.target.checked ? "1" : "" })} />
                  Also include workers who prefer to work in {filters.province}
                </label>
              )}
            </div>
          )}
          <details className="k-span-all k-more-filters" open={moreCount > 0 || undefined}>
            <summary>More filters{moreCount > 0 && ` (${moreCount})`}</summary>
            <div className="k-filters k-filters-inner">
              <div className="k-field">
                <label className="k-label" htmlFor="f-exp">Minimum experience (years)</label>
                <DebouncedInput id="f-exp" className="k-input" type="number" min={0} max={70} step={0.5} inputMode="decimal"
                  value={filters.exp} onCommit={(exp) => update({ exp })} />
              </div>
              <div className="k-field">
                <label className="k-label" htmlFor="f-by">Available by</label>
                <input id="f-by" className="k-input" type="date" value={filters.by} onChange={(e) => update({ by: e.target.value })} />
              </div>
              <div className="k-field">
                <label className="k-label" htmlFor="f-assigned">Assignment</label>
                <select id="f-assigned" className="k-select" value={filters.assigned} onChange={(e) => update({ assigned: e.target.value })}>
                  <option value="">Any</option>
                  <option value="free">Not assigned</option>
                  <option value="assigned">Currently assigned</option>
                </select>
              </div>
              <div className="k-field">
                <label className="k-label" htmlFor="f-rate">Maximum daily rate (₱)</label>
                <DebouncedInput id="f-rate" className="k-input" type="number" min={0} step={50} inputMode="numeric"
                  value={filters.rate} onCommit={(rate) => update({ rate })} />
              </div>
              <div className="k-field">
                <label className="k-label" htmlFor="f-cert">Valid certification</label>
                <DebouncedInput id="f-cert" className="k-input" type="search" placeholder="e.g. NC II"
                  value={filters.cert} onCommit={(cert) => update({ cert })} />
              </div>
              <div className="k-field">
                <label className="k-label" htmlFor="f-lang">Speaks</label>
                <select id="f-lang" className="k-select" value={filters.lang} onChange={(e) => update({ lang: e.target.value })}>
                  <option value="">Any language</option>
                  {COMMON_LANGUAGES.map((l) => <option key={l} value={l}>{l}</option>)}
                </select>
              </div>
              <div className="k-span-all k-filter-checks">
                <label className="k-check">
                  <input type="checkbox" checked={Boolean(filters.travel)} onChange={(e) => update({ travel: e.target.checked ? "1" : "" })} />
                  Willing to travel
                </label>
                <label className="k-check">
                  <input type="checkbox" checked={Boolean(filters.contact)} onChange={(e) => update({ contact: e.target.checked ? "1" : "" })} />
                  Has a phone or email
                </label>
                <label className="k-check">
                  <input type="checkbox" checked={Boolean(filters.tools)} onChange={(e) => update({ tools: e.target.checked ? "1" : "" })} />
                  Has own tools / PPE
                </label>
              </div>
            </div>
          </details>
        </div>
        {!data && loading && <p className="k-helper" role="status" style={{ padding: 25 }}>Loading…</p>}

        {data && data.rows.length === 0 && (
          filtered ? (
            <EmptyState icon={SearchX} title="No workers match these filters"
              action={<button type="button" className="k-btn k-btn-outline" onClick={() => { setQInput(""); setParams({}, { replace: true }); }}>Clear filters</button>}>
              Try another skill or widen the location.
            </EmptyState>
          ) : (
            <EmptyState icon={Users} title="No workers yet"
              action={can.editWorkers(role, extras) && <Link to="/workers/new" className="k-btn k-btn-outline">Add worker</Link>}>
              {can.editWorkers(role, extras) ? "Add your first worker to start building the directory." : "Workers will appear here once they’re added."}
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
                        <span className="k-person">
                          <WorkerAvatar name={w.full_name} url={photos[w.id]} />
                          <span>
                            <Link className="k-row-link" to={`/workers/${w.id}`}>{w.full_name}</Link>
                            <span className="k-cell-sub">{w.phone ?? w.email ?? "No contact recorded"}</span>
                          </span>
                        </span>
                      </td>
                      <td data-label="Skills"><SkillBadges skills={w.skills} /></td>
                      <td data-label="Location">{placeText(w)}</td>
                      <td data-label="Experience">
                        <span>
                          {w.experience_years != null ? `${w.experience_years} ${Number(w.experience_years) === 1 ? "yr" : "yrs"}` : "—"}
                          {w.daily_rate != null && <span className="k-cell-sub">₱{Number(w.daily_rate).toLocaleString("en-PH")}/day</span>}
                        </span>
                      </td>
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
