import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CalendarCheck, PartyPopper } from "lucide-react";
import { WorkersHeader } from "./WorkersHeader";
import { Panel } from "@/components/kova/Panel";
import { Notice } from "@/components/kova/Notice";
import { EmptyState } from "@/components/kova/EmptyState";
import { InfoDialog } from "@/components/kova/Dialogs";
import { RequireRole } from "@/app/RequireAuth";
import { useScreenData } from "@/hooks/useScreenData";
import { setFreshDays, useFreshDays } from "@/hooks/useSettings";
import { useRole } from "@/lib/auth";
import { availabilityView } from "@/lib/availability";
import { friendlyError } from "@/lib/errors";
import { can } from "@/lib/roles";
import { confirmAvailability, listWorkers, noFilters, PAGE_SIZE, placeText, type WorkerRow } from "./api";
import { SkillBadges } from "./SkillBadges";
import { WeekPlan } from "./WeekPlan";
import { PillTabs } from "@/components/kova/Tabs";

export function AvailabilityPage() {
  return (
    <RequireRole allow={can.editWorkers}>
      <UpdateAvailability />
    </RequireRole>
  );
}

function UpdateAvailability() {
  const role = useRole();
  const freshDays = useFreshDays();
  const [params, setParams] = useSearchParams();
  const view: "check" | "week" = params.get("view") === "week" ? "week" : "check";
  const page = view === "check" ? Math.max(0, Number(params.get("page") ?? 0) || 0) : 0;
  // Name search, so a worker can be found however many need a check. A new search starts at page 1.
  const q = view === "check" ? params.get("q") ?? "" : "";
  const setQuery = (v: string) => setParams(v ? { q: v } : {}, { replace: true });
  const goTo = (n: number) => setParams({ ...(q ? { q } : {}), page: String(n) });
  const [notice, setNotice] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [unavailableFor, setUnavailableFor] = useState<WorkerRow | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const { data, error, loading, reload } = useScreenData(
    () => listWorkers({ ...noFilters, q, status: "needs_confirmation", page }),
    [page, q, freshDays],
  );

  const act = async (w: WorkerRow, fn: () => Promise<void>, done: string) => {
    setBusy(w.id);
    setRowError(null);
    try {
      await fn();
      setNotice(done);
      await reload();
    } catch (e) {
      setRowError(`${w.full_name}: ${friendlyError(e)}`);
    } finally {
      setBusy(null);
    }
  };

  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <div className="worker-directory">
      <WorkersHeader tabAction={role === "admin" && (
        <button type="button" className="k-btn k-btn-outline" onClick={() => setSettingsOpen(true)}>Freshness: {freshDays} days</button>
      )} />
      <div style={{ marginBottom: 20 }}>
        <PillTabs label="Availability" value={view} onChange={(v) => setParams(v === "week" ? { view: "week" } : {})}
          tabs={[{ id: "check", label: "Needs a check", count: data?.total }, { id: "week", label: "Week plan" }]} />
      </div>
      {view === "week" ? <WeekPlan /> : (<>
      <div className="k-stack" style={{ marginBottom: 20 }}>
        <p className="k-helper" style={{ margin: 0 }}>Confirm availability after you’ve spoken with each worker.</p>
        {notice && <Notice tone="success" onDismiss={() => setNotice(null)}>{notice}</Notice>}
        {rowError && <Notice tone="error">{rowError}</Notice>}
        {error && <Notice tone="error" action={<button type="button" className="k-btn k-btn-outline" onClick={() => void reload()}>Try again</button>}>{error}</Notice>}
        <p className="k-helper" style={{ margin: 0 }}>
          Workers marked Available whose availability was never confirmed or is older than {freshDays} days (a product default an Admin can change).
        </p>
      </div>

      <Panel icon={CalendarCheck} title="Needs confirmation" count={data?.total} padded={false}
        footer={data && pages > 1 && (
          <div className="k-pager">
            <button type="button" className="k-btn k-btn-outline" disabled={page === 0} onClick={() => goTo(page - 1)}>Previous page</button>
            <span>Page {page + 1} of {pages}</span>
            <button type="button" className="k-btn k-btn-outline" disabled={page + 1 >= pages} onClick={() => goTo(page + 1)}>Next page</button>
          </div>
        )}>
        <div className="k-filters">
          <div className="k-field">
            <label className="k-label" htmlFor="av-q">Name</label>
            <input id="av-q" className="k-input" type="search" placeholder="Search by name" value={q} onChange={(e) => setQuery(e.target.value)} />
          </div>
        </div>
        {!data && loading && <p className="k-helper" role="status" style={{ padding: 25 }}>Loading…</p>}
        {data && data.rows.length === 0 && (q ? (
          <EmptyState icon={PartyPopper} title="No one by that name needs a check">
            Try another name, or clear the search to see everyone.
          </EmptyState>
        ) : (
          <EmptyState icon={PartyPopper} title="Everyone is up to date">
            No available workers need an availability check right now.
          </EmptyState>
        ))}
        {data && data.rows.length > 0 && (
          <div className="k-table-wrap">
            <table className="k-table">
              <thead><tr><th scope="col">Worker</th><th scope="col">Skills</th><th scope="col">Last confirmed</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {data.rows.map((w) => (
                  <tr key={w.id}>
                    <td data-label="Worker">
                      <span>
                        <Link className="k-row-link" to={`/workers/${w.id}`}>{w.full_name}</Link>
                        <span className="k-cell-sub">{w.phone ?? w.email ?? "No contact recorded"} · {placeText(w)}</span>
                      </span>
                    </td>
                    <td data-label="Skills"><SkillBadges skills={w.skills} /></td>
                    <td data-label="Last confirmed">{availabilityView(w, freshDays).detail}</td>
                    <td data-label="Actions">
                      <div className="k-toolbar-row">
                        <button type="button" className="k-btn k-btn-primary" disabled={busy === w.id}
                          onClick={() => void act(w, () => confirmAvailability(w.id, "available", w.available_from), `${w.full_name} confirmed available.`)}>
                          {busy === w.id ? "Saving…" : "Confirm available"}
                        </button>
                        <button type="button" className="k-btn k-btn-outline" disabled={busy === w.id} onClick={() => setUnavailableFor(w)}>
                          Not available
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      </>)}

      <UnavailableDialog worker={unavailableFor} onClose={() => setUnavailableFor(null)}
        onSave={(w, from) => act(w, () => confirmAvailability(w.id, "unavailable", from || null),
          `${w.full_name} marked unavailable${from ? ` until ${from}` : ""}.`)} />
      {role === "admin" && <FreshnessDialog open={settingsOpen} onOpenChange={setSettingsOpen} current={freshDays} />}
    </div>
  );
}

function UnavailableDialog({ worker, onClose, onSave }: {
  worker: WorkerRow | null; onClose: () => void; onSave: (w: WorkerRow, from: string) => Promise<void>;
}) {
  const [from, setFrom] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <InfoDialog
      open={Boolean(worker)}
      onOpenChange={(o) => { if (!o && !busy) { onClose(); setFrom(""); } }}
      title={worker ? `${worker.full_name} isn’t available` : ""}
      description="They’ll stop appearing as a match. Add the date they’ll be free if they told you."
      footer={<>
        <button type="button" className="k-btn k-btn-outline" disabled={busy} onClick={() => { onClose(); setFrom(""); }}>Go back</button>
        <button type="button" className="k-btn k-btn-primary" disabled={busy} onClick={async () => {
          if (!worker) return;
          setBusy(true);
          try { await onSave(worker, from); } finally { setBusy(false); onClose(); setFrom(""); }
        }}>{busy ? "Saving…" : "Mark not available"}</button>
      </>}
    >
      <div className="k-field">
        <label className="k-label" htmlFor="u-from">Available again from (optional)</label>
        <input id="u-from" className="k-input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
      </div>
    </InfoDialog>
  );
}

function FreshnessDialog({ open, onOpenChange, current }: { open: boolean; onOpenChange: (o: boolean) => void; current: number }) {
  const [value, setValue] = useState(String(current));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = Number(value);
  const valid = Number.isInteger(n) && n >= 1 && n <= 90;
  return (
    <InfoDialog
      open={open}
      onOpenChange={(o) => { if (!busy) { onOpenChange(o); setValue(String(current)); setError(null); } }}
      title="Availability freshness"
      description="Confirmations older than this count as needing a new check. The proposed default is 7 days."
      footer={<>
        <button type="button" className="k-btn k-btn-outline" disabled={busy} onClick={() => onOpenChange(false)}>Keep {current} days</button>
        <button type="button" className="k-btn k-btn-primary" disabled={busy || !valid} onClick={async () => {
          setBusy(true);
          setError(null);
          try { await setFreshDays(n); onOpenChange(false); } catch (e) { setError(friendlyError(e)); } finally { setBusy(false); }
        }}>{busy ? "Saving…" : "Save setting"}</button>
      </>}
    >
      {error && <Notice tone="error">{error}</Notice>}
      <div className="k-field">
        <label className="k-label" htmlFor="fresh">Days (1–90)</label>
        <input id="fresh" className="k-input" type="number" min={1} max={90} value={value} onChange={(e) => setValue(e.target.value)} aria-invalid={!valid} />
      </div>
    </InfoDialog>
  );
}
