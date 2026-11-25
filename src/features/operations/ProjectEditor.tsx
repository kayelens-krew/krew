import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { PageHeader } from "@/components/kova/PageHeader";
import { Notice } from "@/components/kova/Notice";
import { LeaveGuard } from "@/components/kova/Dialogs";
import { FormSection } from "@/components/kova/Steps";
import { RequireRole } from "@/app/RequireAuth";
import { useUnsavedChanges } from "@/hooks/useUnsavedChanges";
import { friendlyError } from "@/lib/errors";
import { can } from "@/lib/roles";
import { ProvinceCityFields } from "@/components/ProvinceCityFields";
import { emptyProject, getProject, projectStatusLabel, saveProject, type ProjectDraft, type ProjectStatus } from "./api";

export function ProjectEditorPage() {
  return <RequireRole allow={can.manageProjects}><ProjectEditor /></RequireRole>;
}

function ProjectEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<ProjectDraft>(emptyProject());
  const [baseline, setBaseline] = useState(JSON.stringify(emptyProject()));
  const [loading, setLoading] = useState(Boolean(id));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!id) return;
    getProject(id).then(({ project: p }) => {
      if (!p) throw Object.assign(new Error("This project no longer exists."), { code: "P0002" });
      if (p.archived_at) throw Object.assign(new Error("Archived projects can’t be edited. Restore it first."), { code: "P0001" });
      const d: ProjectDraft = {
        name: p.name, site_province: p.site_province ?? "", site_city: p.site_city ?? "", site_address: p.site_address ?? "",
        start_date: p.start_date ?? "", end_date: p.end_date ?? "", status: p.status, notes: p.notes ?? "",
      };
      setDraft(d);
      setBaseline(JSON.stringify(d));
    }).catch((e) => setError(friendlyError(e))).finally(() => setLoading(false));
  }, [id]);

  const dirty = JSON.stringify(draft) !== baseline;
  const blocker = useUnsavedChanges(dirty && !saving);
  const set = <K extends keyof ProjectDraft>(k: K, v: ProjectDraft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const datesBad = Boolean(draft.start_date && draft.end_date && draft.end_date < draft.start_date);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft.name.trim() || datesBad || saving) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await saveProject(draft, id);
      setBaseline(JSON.stringify(draft));
      navigate(`/projects/${saved}`, { state: { notice: id ? "Project updated." : "Project added. Add its staffing needs next." } });
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p className="k-helper" role="status">Loading…</p>;
  return (
    <div className="projects-shell">
      <PageHeader eyebrow="Operations" title={id ? "Edit project" : "Add project"} description="Where the work is and when it runs." back />
      <form className="k-form-card k-form-width" onSubmit={(e) => void submit(e)} noValidate>
        <div className="k-stack">
          {error && <Notice tone="error">{error}</Notice>}
          <FormSection n={1} title="Project" hint="Only the name is required.">
            <div className="k-grid">
              <div className="k-field k-span-all">
                <label className="k-label" htmlFor="pr-name">Project name (required)</label>
                <input id="pr-name" className="k-input" value={draft.name} maxLength={160} onChange={(e) => set("name", e.target.value)} />
              </div>
              <div className="k-field">
                <label className="k-label" htmlFor="pr-status">Status</label>
                <select id="pr-status" className="k-select" value={draft.status} onChange={(e) => set("status", e.target.value as ProjectStatus)}>
                  {(Object.keys(projectStatusLabel) as ProjectStatus[]).map((s) => <option key={s} value={s}>{projectStatusLabel[s]}</option>)}
                </select>
              </div>
            </div>
          </FormSection>

          <FormSection n={2} title="Site" hint="Pick the province first, then the city or town. Find workers starts from here.">
            <div className="k-grid">
              <ProvinceCityFields
                province={draft.site_province}
                city={draft.site_city}
                onChange={(place) => setDraft((d) => ({ ...d, site_province: place.province, site_city: place.city }))}
                provinceId="pr-province"
                cityId="pr-city"
                provinceLabel="Site province"
                cityLabel="Site city or town"
                layoutClassName="k-location-fields"
              />
              <div className="k-field k-span-all">
                <label className="k-label" htmlFor="pr-address">Site address</label>
                <input id="pr-address" className="k-input" value={draft.site_address} maxLength={300} onChange={(e) => set("site_address", e.target.value)} />
              </div>
            </div>
          </FormSection>

          <FormSection n={3} title="Schedule">
            <div className="k-grid">
              <div className="k-field">
                <label className="k-label" htmlFor="pr-start">Start date</label>
                <input id="pr-start" className="k-input" type="date" value={draft.start_date} onChange={(e) => set("start_date", e.target.value)} />
              </div>
              <div className="k-field">
                <label className="k-label" htmlFor="pr-end">End date</label>
                <input id="pr-end" className="k-input" type="date" value={draft.end_date} aria-invalid={datesBad} onChange={(e) => set("end_date", e.target.value)} />
                {datesBad && <span className="k-field-error">The end date is before the start date.</span>}
              </div>
            </div>
          </FormSection>

          <FormSection n={4} title="Notes">
            <div className="k-field">
              <label className="k-label" htmlFor="pr-notes">Notes</label>
              <textarea id="pr-notes" className="k-textarea" value={draft.notes} maxLength={4000} onChange={(e) => set("notes", e.target.value)} />
            </div>
          </FormSection>
        </div>
        <div className="k-form-actions">
          <button type="button" className="k-btn k-btn-outline" onClick={() => navigate(-1)}>Cancel</button>
          <button type="submit" className="k-btn k-btn-primary" disabled={!draft.name.trim() || datesBad || saving}>
            {saving ? "Saving…" : id ? "Save changes" : "Save project"}
          </button>
        </div>
        <LeaveGuard blocker={blocker} />
      </form>
    </div>
  );
}
