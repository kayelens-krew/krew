import { useState, type FormEvent } from "react";
import { BriefcaseBusiness, Pencil, Plus, Trash2 } from "lucide-react";
import { Panel } from "@/components/kova/Panel";
import { Notice } from "@/components/kova/Notice";
import { ConfirmDialog, InfoDialog } from "@/components/kova/Dialogs";
import { ProvinceCityFields } from "@/components/ProvinceCityFields";
import { useScreenData } from "@/hooks/useScreenData";
import { friendlyError, must } from "@/lib/errors";
import { supabase } from "@/lib/supabase";
import { formatDay } from "@/lib/time";

export interface PastJob {
  id: string;
  worker_id: string;
  project_name: string;
  company: string | null;
  site_province: string | null;
  site_city: string | null;
  role: string | null;
  start_date: string | null;
  end_date: string | null;
  notes: string | null;
}

interface Draft {
  project_name: string; company: string; site_province: string; site_city: string; role: string;
  start_date: string; end_date: string; notes: string;
}

const empty = (): Draft => ({ project_name: "", company: "", site_province: "", site_city: "", role: "", start_date: "", end_date: "", notes: "" });
const toDraft = (j: PastJob): Draft => ({
  project_name: j.project_name, company: j.company ?? "", site_province: j.site_province ?? "", site_city: j.site_city ?? "",
  role: j.role ?? "", start_date: j.start_date ?? "", end_date: j.end_date ?? "", notes: j.notes ?? "",
});
const nul = (s: string) => s.trim() || null;

function db() {
  if (!supabase) throw new Error("Supabase is not configured");
  return supabase;
}

async function listPastJobs(workerId: string) {
  return must(await db().from("worker_past_jobs").select("*").eq("worker_id", workerId)
    .order("start_date", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false })) as PastJob[];
}

async function savePastJob(workerId: string, d: Draft, id?: string) {
  const row = {
    project_name: d.project_name.trim(), company: nul(d.company), site_province: nul(d.site_province), site_city: nul(d.site_city),
    role: nul(d.role), start_date: d.start_date || null, end_date: d.end_date || null, notes: nul(d.notes),
  };
  if (id) must(await db().from("worker_past_jobs").update(row).eq("id", id));
  else must(await db().from("worker_past_jobs").insert({ ...row, worker_id: workerId }));
}

async function deletePastJob(id: string) {
  must(await db().from("worker_past_jobs").delete().eq("id", id));
}

/** "Jan 2024 – Mar 2024", "From Jan 2024", or nothing when no dates were given. */
export function dateRange(start: string | null, end: string | null) {
  if (start && end) return `${formatDay(start)} – ${formatDay(end)}`;
  if (start) return `From ${formatDay(start)}`;
  if (end) return `Until ${formatDay(end)}`;
  return "";
}

/** Work done before KREW, entered by anyone who can edit the worker. */
export function PastJobsPanel({ worker, editable }: { worker: { id: string; full_name: string }; editable: boolean }) {
  const { data, error, reload } = useScreenData(() => listPastJobs(worker.id), [worker.id]);
  const [editing, setEditing] = useState<PastJob | "new" | null>(null);
  const [removing, setRemoving] = useState<PastJob | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const jobs = data ?? [];

  return (
    <Panel icon={BriefcaseBusiness} title="Past jobs" count={data ? jobs.length : undefined}
      tools={editable && <button type="button" className="k-btn k-btn-outline k-print-hide" onClick={() => setEditing("new")}><Plus size={16} aria-hidden="true" />Add past job</button>}>
      <div className="k-stack">
        {notice && <Notice tone="success" onDismiss={() => setNotice(null)}>{notice}</Notice>}
        {error && <Notice tone="error">{error}</Notice>}
        {data && jobs.length === 0 && (
          <p className="k-helper" style={{ margin: 0 }}>
            No past jobs recorded. {editable ? "Add sites or projects they worked on before KREW." : ""}
          </p>
        )}
        {jobs.length > 0 && (
          <ul className="k-activity">
            {jobs.map((j) => {
              const where = [j.site_city, j.site_province].filter(Boolean).join(", ");
              const when = dateRange(j.start_date, j.end_date);
              return (
                <li key={j.id} className="k-staffing">
                  <span>
                    <strong>{j.project_name}</strong>{j.company ? ` · ${j.company}` : ""}
                    <span className="k-cell-sub">{[j.role, where, when].filter(Boolean).join(" · ") || "No details"}</span>
                    {j.notes && <span className="k-cell-sub">{j.notes}</span>}
                  </span>
                  {editable && (
                    <span className="k-toolbar-row k-print-hide">
                      <button type="button" className="k-btn k-btn-ghost" aria-label={`Edit past job at ${j.project_name}`} onClick={() => setEditing(j)}>
                        <Pencil size={16} aria-hidden="true" />Edit
                      </button>
                      <button type="button" className="k-btn k-btn-ghost" aria-label={`Remove past job at ${j.project_name}`} onClick={() => setRemoving(j)}>
                        <Trash2 size={16} aria-hidden="true" />Remove
                      </button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <PastJobDialog workerName={worker.full_name} job={editing} onClose={() => setEditing(null)}
        onSave={async (d) => {
          const existing = editing !== "new" && editing ? editing : null;
          await savePastJob(worker.id, d, existing?.id);
          setNotice(existing ? "Past job updated." : "Past job added.");
          await reload();
        }} />
      <ConfirmDialog open={Boolean(removing)} onOpenChange={(o) => !o && setRemoving(null)}
        title={`Remove the past job at ${removing?.project_name ?? ""}?`} cancelLabel="Keep it" confirmLabel="Remove past job"
        busyLabel="Removing…" danger
        onConfirm={async () => {
          if (!removing) return;
          await deletePastJob(removing.id);
          setNotice("Past job removed.");
          await reload();
        }}>
        It’s removed from {worker.full_name}’s profile. The change is kept in the worker’s history.
      </ConfirmDialog>
    </Panel>
  );
}

function PastJobDialog({ workerName, job, onClose, onSave }: {
  workerName: string; job: PastJob | "new" | null; onClose: () => void; onSave: (d: Draft) => Promise<void>;
}) {
  const [draft, setDraft] = useState<Draft>(empty);
  const [openFor, setOpenFor] = useState<PastJob | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Load the job into the form each time the dialog opens for it.
  if (job !== openFor) {
    setOpenFor(job);
    setDraft(job && job !== "new" ? toDraft(job) : empty());
    setError(null);
  }
  const set = (k: keyof Draft, v: string) => setDraft((d) => ({ ...d, [k]: v }));
  const badDates = Boolean(draft.start_date && draft.end_date && draft.end_date < draft.start_date);
  const ready = Boolean(draft.project_name.trim()) && !badDates;
  const close = () => { if (!busy) onClose(); };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try { await onSave(draft); onClose(); }
    catch (err) { setError(friendlyError(err)); }
    finally { setBusy(false); }
  };

  return (
    <InfoDialog open={job !== null} onOpenChange={(o) => { if (!o) close(); }} wide
      title={job === "new" ? "Add past job" : "Edit past job"}
      description={`A site or project ${workerName} worked on before KREW. Only the site or project name is required.`}>
      <form className="k-stack" onSubmit={(e) => void submit(e)} noValidate>
        {error && <Notice tone="error">{error}</Notice>}
        <div className="k-grid">
          <div className="k-field">
            <label className="k-label" htmlFor="pj-name">Site or project (required)</label>
            <input id="pj-name" className="k-input" maxLength={160} value={draft.project_name} onChange={(e) => set("project_name", e.target.value)} />
          </div>
          <div className="k-field">
            <label className="k-label" htmlFor="pj-company">Company or employer</label>
            <input id="pj-company" className="k-input" maxLength={160} value={draft.company} onChange={(e) => set("company", e.target.value)} />
          </div>
          <div className="k-field">
            <label className="k-label" htmlFor="pj-role">Role or trade</label>
            <input id="pj-role" className="k-input" maxLength={120} placeholder="e.g. Mason" value={draft.role} onChange={(e) => set("role", e.target.value)} />
          </div>
        </div>
        <ProvinceCityFields province={draft.site_province} city={draft.site_city} provinceId="pj-province" cityId="pj-city"
          provinceLabel="Site province" cityLabel="Site city or town"
          onChange={(n) => setDraft((d) => ({ ...d, site_province: n.province, site_city: n.city }))} />
        <div className="k-grid">
          <div className="k-field">
            <label className="k-label" htmlFor="pj-start">Started</label>
            <input id="pj-start" className="k-input" type="date" value={draft.start_date} onChange={(e) => set("start_date", e.target.value)} />
          </div>
          <div className="k-field">
            <label className="k-label" htmlFor="pj-end">Finished</label>
            <input id="pj-end" className="k-input" type="date" value={draft.end_date} aria-invalid={badDates || undefined}
              aria-describedby={badDates ? "pj-end-error" : undefined} onChange={(e) => set("end_date", e.target.value)} />
            {badDates && <span id="pj-end-error" className="k-field-error">The finish date is before the start date.</span>}
          </div>
        </div>
        <div className="k-field">
          <label className="k-label" htmlFor="pj-notes">Notes</label>
          <textarea id="pj-notes" className="k-textarea" style={{ minHeight: 80 }} maxLength={500} value={draft.notes} onChange={(e) => set("notes", e.target.value)} />
        </div>
        <div className="k-form-actions" style={{ marginTop: 0 }}>
          <button type="button" className="k-btn k-btn-outline" disabled={busy} onClick={close}>Cancel</button>
          <button type="submit" className="k-btn k-btn-primary" disabled={!ready || busy}>{busy ? "Saving…" : "Save past job"}</button>
        </div>
      </form>
    </InfoDialog>
  );
}
