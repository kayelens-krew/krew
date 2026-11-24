import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CalendarDays, ChevronLeft, ChevronRight, Copy, Users } from "lucide-react";
import { Panel } from "@/components/kova/Panel";
import { Notice } from "@/components/kova/Notice";
import { EmptyState } from "@/components/kova/EmptyState";
import { useScreenData } from "@/hooks/useScreenData";
import { friendlyError } from "@/lib/errors";
import { manilaDate } from "@/lib/time";
import { listWorkers, noFilters, PAGE_SIZE } from "./api";
import {
  addDays, copyWeek, dayLabels, dayStatusLabel, listPlans, mondayOf, nextStatus, setWorkerDay, weekDays, type DayStatus,
} from "./weekPlanData";

/**
 * A week at a glance: each worker's days as Free / Busy / On leave. One tap changes a
 * day and saves it straight away, so there's no Save button to forget.
 */
export function WeekPlan() {
  const [params, setParams] = useSearchParams();
  const today = manilaDate();
  const thisMonday = mondayOf(today);
  const weekParam = params.get("week");
  const monday = weekParam && /^\d{4}-\d{2}-\d{2}$/.test(weekParam) ? mondayOf(weekParam) : thisMonday;
  const days = weekDays(monday);
  const q = params.get("q") ?? "";
  const page = Math.max(0, Number(params.get("page") ?? 0) || 0);
  const update = (next: Record<string, string | null>) => {
    const n = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) { if (v) n.set(k, v); else n.delete(k); }
    setParams(n, { replace: true });
  };

  const [plans, setPlans] = useState<Map<string, Record<string, DayStatus>>>(new Map());
  const [saved, setSaved] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [cellError, setCellError] = useState<string | null>(null);
  const [copying, setCopying] = useState(false);
  // Saves for one cell run in order, so quick taps end on the last one.
  const queue = useRef(new Map<string, Promise<unknown>>());

  const { data, error, loading, reload } = useScreenData(async () => {
    const list = await listWorkers({ ...noFilters, q, page });
    const p = await listPlans(list.rows.map((w) => w.id), days[0], days[6]);
    return { ...list, plans: p };
  }, [q, page, monday]);
  useEffect(() => { if (data) setPlans(data.plans); }, [data]);

  const tap = async (workerId: string, name: string, day: string) => {
    const before = plans.get(workerId)?.[day];
    const next = nextStatus(before);
    const set = (s: DayStatus | null | undefined) => setPlans((m) => {
      const copy = new Map(m);
      const row = { ...copy.get(workerId) };
      if (s) row[day] = s; else delete row[day];
      copy.set(workerId, row);
      return copy;
    });
    set(next);
    setCellError(null);
    const { weekday } = dayLabels(day);
    try {
      const key = `${workerId}:${day}`;
      const run = (queue.current.get(key) ?? Promise.resolve()).catch(() => undefined).then(() => setWorkerDay(workerId, day, next));
      queue.current.set(key, run);
      await run;
      setSaved(`Saved: ${name}, ${weekday}: ${next ? dayStatusLabel[next] : "not set"}.`);
    } catch (e) {
      set(before);
      setSaved("");
      setCellError(`${name}, ${weekday}: ${friendlyError(e)}`);
    }
  };

  const copyLastWeek = async () => {
    setCopying(true);
    setNotice(null);
    setCellError(null);
    try {
      const n = await copyWeek(addDays(monday, -7), monday);
      setNotice(n ? `Copied ${n} day${n === 1 ? "" : "s"} from last week. Days you'd already set were kept.` : "Nothing to copy: last week has no plan, or this week is already filled in.");
      await reload();
    } catch (e) {
      setCellError(friendlyError(e));
    } finally {
      setCopying(false);
    }
  };

  const first = dayLabels(days[0]);
  const last = dayLabels(days[6]);
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <div className="k-stack">
      <p className="k-helper" style={{ margin: 0 }}>
        Tap a day to change it: <strong>Free</strong>, then <strong>Busy</strong>, then <strong>On leave</strong>, then back to not set.
        Each tap saves straight away. Find workers shows this plan for the job’s start date.
      </p>
      {notice && <Notice tone="success" onDismiss={() => setNotice(null)}>{notice}</Notice>}
      {cellError && <Notice tone="error">{cellError}</Notice>}
      {error && <Notice tone="error" action={<button type="button" className="k-btn k-btn-outline" onClick={() => void reload()}>Try again</button>}>{error}</Notice>}

      <Panel icon={CalendarDays} title="Week plan" count={data?.total} padded={false}
        tools={
          <div className="k-week-nav">
            <button type="button" className="k-btn k-btn-outline k-btn-icon" aria-label="Previous week"
              onClick={() => update({ week: addDays(monday, -7), page: null })}><ChevronLeft size={18} aria-hidden="true" /></button>
            <span className="k-week-range" aria-live="polite">{first.date} – {last.date}{monday === thisMonday ? " · This week" : ""}</span>
            <button type="button" className="k-btn k-btn-outline k-btn-icon" aria-label="Next week"
              onClick={() => update({ week: addDays(monday, 7), page: null })}><ChevronRight size={18} aria-hidden="true" /></button>
            {monday !== thisMonday && <button type="button" className="k-btn k-btn-ghost" onClick={() => update({ week: null, page: null })}>This week</button>}
            <button type="button" className="k-btn k-btn-outline" disabled={copying} onClick={() => void copyLastWeek()}>
              <Copy size={16} aria-hidden="true" />{copying ? "Copying…" : "Copy last week"}
            </button>
          </div>
        }
        footer={data && pages > 1 && (
          <div className="k-pager">
            <button type="button" className="k-btn k-btn-outline" disabled={page === 0} onClick={() => update({ page: String(page - 1) })}>Previous page</button>
            <span>Page {page + 1} of {pages}</span>
            <button type="button" className="k-btn k-btn-outline" disabled={page + 1 >= pages} onClick={() => update({ page: String(page + 1) })}>Next page</button>
          </div>
        )}>
        <div className="k-filters">
          <div className="k-field">
            <label className="k-label" htmlFor="wk-q">Name</label>
            <input id="wk-q" className="k-input" type="search" placeholder="Search by name" value={q}
              onChange={(e) => update({ q: e.target.value || null, page: null })} />
          </div>
        </div>
        <ul className="k-week-legend" aria-label="What the colours mean">
          {(["free", "busy", "leave"] as const).map((s) => <li key={s}><span className={`k-day is-${s}`} aria-hidden="true" />{dayStatusLabel[s]}</li>)}
          <li><span className="k-day" aria-hidden="true" />Not set</li>
        </ul>
        <p className="sr-only" role="status">{saved}</p>
        {!data && loading && <p className="k-helper" role="status" style={{ padding: 25 }}>Loading…</p>}
        {data && data.rows.length === 0 && (
          <EmptyState icon={Users} title={q ? "No one by that name" : "No workers yet"}>
            {q ? "Try another name, or clear the search." : "Add workers first, then plan their week here."}
          </EmptyState>
        )}
        {data && data.rows.length > 0 && (
          <div className="k-week-wrap">
            <table className="k-week">
              <caption className="sr-only">Week of {first.date}: each worker’s days</caption>
              <thead>
                <tr>
                  <th scope="col">Worker</th>
                  {days.map((d) => {
                    const l = dayLabels(d);
                    return <th key={d} scope="col" className={d === today ? "is-today" : undefined}>{l.weekday}<span>{l.date}</span></th>;
                  })}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((w) => (
                  <tr key={w.id}>
                    <th scope="row"><Link className="k-row-link" to={`/workers/${w.id}`}>{w.full_name}</Link></th>
                    {days.map((d) => {
                      const s = plans.get(w.id)?.[d];
                      const { weekday, date } = dayLabels(d);
                      return (
                        <td key={d} className={d === today ? "is-today" : undefined}>
                          <button type="button" className={`k-day${s ? ` is-${s}` : ""}`}
                            aria-label={`${w.full_name}, ${weekday} ${date}: ${s ? dayStatusLabel[s] : "not set"}. Tap to change.`}
                            onClick={() => void tap(w.id, w.full_name, d)}>
                            {s ? dayStatusLabel[s].replace("On leave", "Leave") : "–"}
                          </button>
                        </td>
                      );
                    })}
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
