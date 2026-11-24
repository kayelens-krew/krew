import { useEffect, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Check, CircleAlert, Search, SearchX, TriangleAlert, UserCheck } from "lucide-react";
import { WorkersHeader } from "@/features/workers/WorkersHeader";
import { Panel } from "@/components/kova/Panel";
import { Notice } from "@/components/kova/Notice";
import { StatusPill } from "@/components/kova/StatusPill";
import { EmptyState } from "@/components/kova/EmptyState";
import { StepIndicator, StickyActionBar } from "@/components/kova/Steps";
import { ProvinceCityFields } from "@/components/ProvinceCityFields";
import { useScreenData } from "@/hooks/useScreenData";
import { useRole } from "@/lib/auth";
import { daysAgoText, formatDay, manilaDate } from "@/lib/time";
import { listSkills, placeText, type SkillRef } from "@/features/workers/api";
import { SkillBadges } from "@/features/workers/SkillBadges";
import { useWorkerPhotos } from "@/features/workers/photos";
import { RehireLine, useRehire } from "@/features/workers/RehireBadge";
import { WorkerAvatar } from "@/components/kova/WorkerAvatar";
import { dayLabels, dayStatusLabel, listPlans, type DayStatus } from "@/features/workers/weekPlanData";
import { matchWorkers, type JobQuery, type MatchHit } from "./api";

function readQuery(p: URLSearchParams): JobQuery {
  return {
    skills: (p.get("skills") ?? "").split(",").filter(Boolean),
    province: p.get("province") ?? "",
    city: p.get("city") ?? "",
    start: p.get("start") ?? "",
    headcount: Math.max(1, Number(p.get("headcount") ?? 1) || 1),
  };
}

/** Extra content per result row (Day 3 adds Admin shortlist/propose actions). */
export type RowActions = (hit: MatchHit, query: JobQuery) => ReactNode;

export function FindWorkersPage({ rowActions, shortlistStep }: { rowActions?: RowActions; shortlistStep?: ReactNode } = {}) {
  const role = useRole();
  const [params, setParams] = useSearchParams();
  const query = readQuery(params);
  const showResults = params.get("step") === "results" && query.skills.length > 0 && Boolean(query.start);
  const steps = role === "admin" ? ["Job", "Results", "Shortlist"] : ["Job", "Results"];
  const current = params.get("step") === "shortlist" && role === "admin" ? 2 : showResults ? 1 : 0;

  return (
    <div className="worker-matching">
      <WorkersHeader />
      <p className="k-lede">What's the job? Answer two questions, then press <strong>Find workers</strong>. We list the best matches first and show why each one fits.</p>
      <StepIndicator steps={steps} current={current} />
      {current === 2 && shortlistStep}
      {current === 1 && <Results query={query} rowActions={rowActions}
        onEdit={() => { const n = new URLSearchParams(params); n.delete("step"); setParams(n); }} />}
      {current === 0 && <JobForm initial={query} onSubmit={(q) => setParams({
        skills: q.skills.join(","), ...(q.province && { province: q.province }), ...(q.city && { city: q.city }),
        start: q.start, headcount: String(q.headcount), step: "results",
      })} />}
    </div>
  );
}

function JobForm({ initial, onSubmit }: { initial: JobQuery; onSubmit: (q: JobQuery) => void }) {
  const [skills, setSkills] = useState<SkillRef[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState<JobQuery>({ ...initial, start: initial.start || manilaDate() });

  useEffect(() => {
    listSkills().then(setSkills).catch(() => setError("Couldn’t load the skill list. Check your connection and try again."));
  }, []);

  const toggle = (id: string) => setQ((x) => ({
    ...x, skills: x.skills.includes(id) ? x.skills.filter((s) => s !== id) : [...x.skills, id],
  }));
  const stillNeeded = [q.skills.length === 0 && "a required skill", !q.start && "a start date"].filter(Boolean) as string[];
  const chosen = skills.filter((s) => q.skills.includes(s.id)).map((s) => s.label);

  return (
    <div className="k-has-sticky-bar">
      {error && <div style={{ marginBottom: 16 }}><Notice tone="error">{error}</Notice></div>}
      <form className="k-form-card k-form-width" onSubmit={(e) => { e.preventDefault(); if (!stillNeeded.length) onSubmit(q); }}>
        <div className="k-stack">
          <p className="k-step-label" style={{ margin: 0 }}>1. What work is needed?</p>
          <p className="k-helper" style={{ margin: 0 }}>Pick one or more. Workers must have every skill you pick.</p>
          <div className="k-skill-pick" role="group" aria-label="Required skills">
            {skills.map((s) => (
              <button key={s.id} type="button" className="k-skill-chip" aria-pressed={q.skills.includes(s.id)} onClick={() => toggle(s.id)}>
                {s.label}
              </button>
            ))}
          </div>
          <p className="k-step-label" style={{ margin: "12px 0 0" }}>2. Where, when and how many?</p>
          <p className="k-helper" style={{ margin: 0 }}>For example: 2 masons in Dagupan City, starting Friday. Leave the place empty to search everywhere.</p>
          <div className="k-grid k-grid-4">
            <ProvinceCityFields
              province={q.province}
              city={q.city}
              onChange={(place) => setQ((x) => ({ ...x, ...place }))}
              provinceId="j-province"
              cityId="j-city"
              provincePlaceholder="Any province"
              layoutClassName="k-location-fields"
            />
            <div className="k-field">
              <label className="k-label" htmlFor="j-start">Start date (required)</label>
              <input id="j-start" className="k-input" type="date" required value={q.start}
                onChange={(e) => setQ((x) => ({ ...x, start: e.target.value }))} />
            </div>
            <div className="k-field">
              <label className="k-label" htmlFor="j-count">Workers needed</label>
              <input id="j-count" className="k-input" type="number" min={1} max={200} value={q.headcount}
                onChange={(e) => setQ((x) => ({ ...x, headcount: Math.max(1, Number(e.target.value) || 1) }))} />
            </div>
          </div>
        </div>
        <StickyActionBar
          summary={<>
            <span>{chosen.length ? chosen.join(" + ") : "No skill chosen"}</span>
            <span>{[q.city, q.province].filter(Boolean).join(", ") || "Any location"}{q.start && ` · from ${formatDay(q.start)}`} · {q.headcount} needed</span>
          </>}
          stillNeeded={stillNeeded}
          label="Find workers"
          onContinue={() => onSubmit(q)}
        />
      </form>
    </div>
  );
}

/**
 * Why a worker fits, as short ticks: ✓ for what fits, ⚠ for what to check first.
 * Location tiers 1 and up fit (same city, work area, province, or willing to travel).
 */
function Reasons({ h, required, pending, plan, start }: {
  h: MatchHit; required: SkillRef[]; pending?: boolean; plan?: DayStatus; start: string;
}) {
  const on = dayLabels(start).weekday;
  const items: { ok: boolean; text: string }[] = [
    ...required.map((s) => ({ ok: true, text: s.label })),
    ...(h.location_reason ? [{ ok: h.location_tier >= 1, text: h.location_reason }] : []),
    // The week plan for the start day, when someone has filled it in.
    ...(plan ? [{ ok: plan === "free", text: plan === "leave" ? `On leave on ${on}` : `${dayStatusLabel[plan]} on ${on}` }] : []),
    h.availability_confirmed_at
      ? { ok: !pending, text: `Confirmed ${daysAgoText(h.availability_confirmed_at)}` }
      : { ok: false, text: "Never confirmed" },
    ...(h.experience_years != null ? [{ ok: true, text: `${h.experience_years} yrs experience` }] : []),
  ];
  return (
    <ul className="k-reasons" aria-label="Why they fit">
      {items.map((r) => (
        <li key={r.text} className={r.ok ? "is-ok" : "is-check"}>
          {r.ok ? <Check size={14} aria-hidden="true" /> : <TriangleAlert size={14} aria-hidden="true" />}
          <span className="sr-only">{r.ok ? "Fits: " : "Check: "}</span>{r.text}
        </li>
      ))}
    </ul>
  );
}

function Results({ query, onEdit, rowActions }: { query: JobQuery; onEdit: () => void; rowActions?: RowActions }) {
  const key = JSON.stringify(query);
  const { data, error, loading, reload } = useScreenData(async () => {
    const [skills, result] = await Promise.all([listSkills(), matchWorkers(query)]);
    return { skills, result };
   
  }, [key]);

  const required = data?.skills.filter((s) => query.skills.includes(s.id)) ?? [];
  const where = [query.city, query.province].filter(Boolean).join(", ") || "any location";

  return (
    <div className="k-stack">
      <div className="k-toolbar-row">
        <p className="k-body" style={{ margin: 0, flex: 1 }}>
          <strong>{required.map((s) => s.label).join(" + ") || "…"}</strong> in {where} from {formatDay(query.start)} · {query.headcount} needed
        </p>
        <button type="button" className="k-btn k-btn-outline" onClick={onEdit}>Change job details</button>
      </div>
      {error && (
        <Notice tone="error" action={<button type="button" className="k-btn k-btn-outline" onClick={() => void reload()}>Try again</button>}>
          {data ? `Couldn’t refresh. Showing older results. ${error}` : error}
        </Notice>
      )}
      {!data && loading && <p className="k-helper" role="status">Finding workers…</p>}
      {data && (
        <>
          <Notice tone={data.result.totals.matches >= query.headcount ? "success" : "info"}>
            {data.result.totals.matches} confirmed match{data.result.totals.matches === 1 ? "" : "es"} for {query.headcount} needed
            {data.result.totals.needs_confirmation > 0 && ` · ${data.result.totals.needs_confirmation} more need an availability check`}.
            {" "}Matches are suggestions — contact the worker before assigning them.
          </Notice>

          <ResultGroup icon={UserCheck} title="Matches" tools={data.result.matches.length > 1 && <span className="k-helper">Best matches first</span>} rows={data.result.matches} required={required} query={query} rowActions={rowActions}
            empty={<EmptyState icon={SearchX} title="No matches"
              action={<button type="button" className="k-btn k-btn-outline" onClick={onEdit}>Adjust filters</button>}>
              {data.result.totals.needs_confirmation > 0
                ? "Nobody with confirmed availability fits yet. Check the workers below who need confirmation."
                : "Try another skill or widen the location."}
            </EmptyState>} />

          {data.result.needs_confirmation.length > 0 && (
            <ResultGroup icon={CircleAlert} title="Needs confirmation" rows={data.result.needs_confirmation} required={required} query={query}
              note={`Their availability is unknown or older than ${data.result.fresh_days} days. Contact them before relying on it.`}
              pending rowActions={rowActions} />
          )}

          {(data.result.totals.not_available + data.result.totals.later_start + data.result.totals.reserved) > 0 && (
            <p className="k-helper" style={{ margin: 0 }}>
              Not shown: {[
                data.result.totals.not_available && `${data.result.totals.not_available} marked unavailable or inactive`,
                data.result.totals.reserved && `${data.result.totals.reserved} already assigned`,
                data.result.totals.later_start && `${data.result.totals.later_start} available only after ${formatDay(query.start)}`,
              ].filter(Boolean).join(" · ")}.
            </p>
          )}
        </>
      )}
    </div>
  );
}

function ResultGroup({ icon, title, rows, required, query, empty, note, pending, rowActions, tools }: {
  icon: typeof Search; title: string; rows: MatchHit[]; required: SkillRef[]; query: JobQuery;
  empty?: ReactNode; note?: string; pending?: boolean; rowActions?: RowActions; tools?: ReactNode;
}) {
  const photos = useWorkerPhotos(rows.map((h) => h.id));
  const rehire = useRehire(rows.map((h) => h.id));
  const plans = useStartDayPlans(rows.map((h) => h.id), query.start);
  return (
    <Panel icon={icon} title={title} count={rows.length} padded={false} footer={note} tools={tools || undefined}>
      {rows.length === 0 ? empty : (
        <div className="k-table-wrap">
          <table className="k-table">
            <thead>
              <tr><th scope="col">Worker</th><th scope="col">Skills</th><th scope="col">Location</th><th scope="col">Availability</th>{rowActions && <th scope="col"><span className="sr-only">Actions</span></th>}</tr>
            </thead>
            <tbody>
              {rows.map((h) => (
                <tr key={h.id}>
                  <td data-label="Worker">
                    <span className="k-person">
                      <WorkerAvatar name={h.full_name} url={photos[h.id]} />
                      <span>
                        <Link className="k-row-link" to={`/workers/${h.id}`}>{h.full_name}</Link>
                        <Reasons h={h} required={required} pending={pending} plan={plans.get(h.id)?.[query.start]} start={query.start} />
                        <RehireLine r={rehire.get(h.id)} />
                      </span>
                    </span>
                  </td>
                  <td data-label="Skills"><SkillBadges skills={h.skills} highlight={query.skills} /></td>
                  <td data-label="Location">
                    {placeText(h)}
                  </td>
                  <td data-label="Availability">
                    <span>
                      <StatusPill status={pending ? "Needs confirmation" : "Available"} />
                      <span className="k-cell-sub">
                        {!h.contact_ready ? "No contact details" : h.phone ? <a className="k-row-link" href={`tel:${h.phone.replace(/[^\d+]/g, "")}`} aria-label={`Call ${h.full_name}, ${h.phone}`}>{h.phone}</a> : h.email}
                        {h.available_from && ` · From ${formatDay(h.available_from)}`}
                      </span>
                    </span>
                  </td>
                  {rowActions && <td data-label="Actions">{rowActions(h, query)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

/** Week-plan entries for the job's start day. A failed lookup just leaves them out. */
function useStartDayPlans(ids: string[], day: string) {
  const [plans, setPlans] = useState<Map<string, Record<string, DayStatus>>>(new Map());
  const key = [...ids].sort().join(",");
  useEffect(() => {
    let cancelled = false;
    listPlans(key ? key.split(",") : [], day, day)
      .then((p) => { if (!cancelled) setPlans(p); })
      .catch(() => { if (!cancelled) setPlans(new Map()); });
    return () => { cancelled = true; };
  }, [key, day]);
  return plans;
}
