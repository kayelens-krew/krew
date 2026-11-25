import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Plus, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/kova/PageHeader";
import { Notice } from "@/components/kova/Notice";
import { Checklist, FormSection } from "@/components/kova/Steps";
import { LeaveGuard } from "@/components/kova/Dialogs";
import { RequireRole } from "@/app/RequireAuth";
import { useUnsavedChanges } from "@/hooks/useUnsavedChanges";
import { friendlyError } from "@/lib/errors";
import { can } from "@/lib/roles";
import { ProvinceCityFields } from "@/components/ProvinceCityFields";
import {
  availabilityLabel, COMMON_LANGUAGES, draftFromWorker, emptyDraft, findDuplicates, getWorker, listSkills, saveWorker,
  type Availability, type DuplicateHit, type IntakeSource, type SkillRef, type WorkerDraft,
} from "./api";

export function WorkerEditorPage() {
  return (
    <RequireRole allow={can.editWorkers}>
      <WorkerEditor />
    </RequireRole>
  );
}

interface Props {
  /** Prefilled values (e.g. from the parser). Marks the form dirty. */
  initial?: Partial<WorkerDraft>;
  /** Extra content shown beside the form (parser source text). */
  aside?: React.ReactNode;
  /** Field notes from the parser, keyed by draft field. */
  fieldNotes?: Partial<Record<keyof WorkerDraft, string>>;
  onSaved?: (id: string) => void;
  embedded?: boolean;
  /** Parser source saved with a new worker in the same transaction. */
  source?: IntakeSource;
}

export function WorkerEditor({ initial, aside, fieldNotes, onSaved, embedded, source }: Props = {}) {
  const { id } = useParams();
  const navigate = useNavigate();
  const editing = Boolean(id) && !embedded;
  const [skills, setSkills] = useState<SkillRef[]>([]);
  const [draft, setDraft] = useState<WorkerDraft>(() => ({ ...emptyDraft(), ...initial }));
  const [baseline, setBaseline] = useState<string>(() => JSON.stringify(emptyDraft()));
  const [updatedAt, setUpdatedAt] = useState<string>();
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [dupes, setDupes] = useState<DuplicateHit[]>([]);
  const [workerName, setWorkerName] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const s = await listSkills();
        if (cancelled) return;
        setSkills(s);
        if (editing && id) {
          const { worker, areas } = await getWorker(id);
          if (cancelled) return;
          if (!worker) throw Object.assign(new Error("This worker no longer exists or you can’t see it."), { code: "P0002" });
          const d = draftFromWorker(worker, areas);
          setDraft(d);
          setBaseline(JSON.stringify(d));
          setUpdatedAt(worker.updated_at);
          setWorkerName(worker.full_name);
        }
        setLoadError(null);
      } catch (e) {
        if (!cancelled) setLoadError(friendlyError(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [editing, id]);

  const dirty = JSON.stringify(draft) !== baseline;
  const blocker = useUnsavedChanges(dirty && !saving);

  // Likely duplicates, checked as the user types. Shown for review; never merged.
  useEffect(() => {
    if (draft.full_name.trim().length < 3 && !draft.phone.trim() && !draft.email.trim()) {
      setDupes([]);
      return;
    }
    const t = setTimeout(() => {
      findDuplicates(draft.full_name, draft.phone, draft.email, editing ? id : undefined)
        .then(setDupes).catch(() => setDupes([]));
    }, 450);
    return () => clearTimeout(t);
  }, [draft.full_name, draft.phone, draft.email, editing, id]);

  const set = <K extends keyof WorkerDraft>(k: K, v: WorkerDraft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const [langInput, setLangInput] = useState("");
  const addLanguage = () => {
    const l = langInput.trim();
    if (!l) return;
    setDraft((d) => d.languages.some((x) => x.toLowerCase() === l.toLowerCase()) ? d : { ...d, languages: [...d.languages, l] });
    setLangInput("");
  };

  const toggleSkill = (sid: string) => setDraft((d) => {
    const has = d.skill_ids.includes(sid);
    const skill_ids = has ? d.skill_ids.filter((x) => x !== sid) : [...d.skill_ids, sid];
    const primary_skill_id = has && d.primary_skill_id === sid ? (skill_ids[0] ?? "") : d.primary_skill_id || sid;
    return { ...d, skill_ids, primary_skill_id };
  });

  const checklist = [
    { label: "Name entered", done: Boolean(draft.full_name.trim()) },
    { label: "At least one skill", done: draft.skill_ids.length > 0 },
    { label: "Phone or email to contact them", done: Boolean(draft.phone.trim() || draft.email.trim()) },
    { label: "Province or city", done: Boolean(draft.province.trim() || draft.city.trim()) },
  ];
  const canSave = checklist[0].done && checklist[1].done && !saving;
  const selectedSkills = useMemo(() => skills.filter((s) => draft.skill_ids.includes(s.id)), [skills, draft.skill_ids]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setSaveError(null);
    try {
      const savedId = await saveWorker(draft, editing ? id : undefined, updatedAt, editing ? undefined : source);
      setBaseline(JSON.stringify(draft));
      if (onSaved) onSaved(savedId);
      else navigate(`/workers/${savedId}`, { state: { notice: editing ? "Worker updated." : "Worker added." } });
    } catch (err) {
      setSaveError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  const note = (k: keyof WorkerDraft) => fieldNotes?.[k] && <span className="k-mark">{fieldNotes[k]}</span>;

  if (loading) return <p className="k-helper" role="status">Loading…</p>;
  if (loadError) {
    return (
      <Notice tone="error" action={<Link className="k-btn k-btn-outline" to="/workers">Back to workers</Link>}>{loadError}</Notice>
    );
  }

  const form = (
    <form className="k-form-card k-form-width worker-editor" onSubmit={(e) => void submit(e)} noValidate>
      <div className="k-stack">
        {saveError && <Notice tone="error">{saveError}</Notice>}
        {dupes.length > 0 && (
          <Notice tone="warning">
            <strong>Possible duplicate{dupes.length > 1 ? "s" : ""}.</strong> Check before saving — records are never merged automatically.
            <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
              {dupes.map((d) => (
                <li key={d.id}>
                  <Link to={`/workers/${d.id}`} target="_blank" rel="noopener">{d.full_name}</Link>
                  {" "}— {d.reason}{d.city || d.province ? ` · ${[d.city, d.province].filter(Boolean).join(", ")}` : ""}
                </li>
              ))}
            </ul>
          </Notice>
        )}

        <FormSection n={1} title="Personal details" hint="Only the name is required.">
          <div className="k-grid">
            <div className="k-field k-span-all">
              <label className="k-label" htmlFor="w-name">Full name (required) {note("full_name")}</label>
              <input id="w-name" className="k-input" value={draft.full_name} maxLength={160} required
                aria-invalid={!draft.full_name.trim() && dirty} onChange={(e) => set("full_name", e.target.value)} />
            </div>
            <div className="k-field">
              <label className="k-label" htmlFor="w-phone">Phone {note("phone")}</label>
              <input id="w-phone" className="k-input" type="tel" value={draft.phone} maxLength={40} onChange={(e) => set("phone", e.target.value)} />
            </div>
            <div className="k-field">
              <label className="k-label" htmlFor="w-email">Email {note("email")}</label>
              <input id="w-email" className="k-input" type="email" value={draft.email} maxLength={254} onChange={(e) => set("email", e.target.value)} />
            </div>
          </div>
        </FormSection>

        <FormSection n={2} title="Where they live" hint="Pick the province first, then the city or town.">
          <div className="k-grid">
            <ProvinceCityFields
              province={draft.province}
              city={draft.city}
              onChange={(place) => setDraft((d) => ({ ...d, ...place }))}
              provinceId="w-province"
              cityId="w-city"
              provinceNote={note("province")}
              cityNote={note("city")}
              layoutClassName="k-location-fields"
            />
          </div>
        </FormSection>

        <FormSection n={3} title="Skills and experience" hint="Tap every skill they have. At least one is required.">
          <p className="k-step-label" style={{ margin: 0 }}>Skills (at least one) {note("skill_ids")}</p>
          <div className="k-skill-pick" role="group" aria-label="Skills">
            {skills.map((s) => (
              <button key={s.id} type="button" className="k-skill-chip" aria-pressed={draft.skill_ids.includes(s.id)}
                onClick={() => toggleSkill(s.id)}>{s.label}</button>
            ))}
          </div>
          <div className="k-grid">
            {selectedSkills.length > 1 && (
              <div className="k-field">
                <label className="k-label" htmlFor="w-primary">Primary skill</label>
                <select id="w-primary" className="k-select" value={draft.primary_skill_id} onChange={(e) => set("primary_skill_id", e.target.value)}>
                  {selectedSkills.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </div>
            )}
            <div className="k-field">
              <label className="k-label" htmlFor="w-exp">Experience in years {note("experience_years")}</label>
              <input id="w-exp" className="k-input" type="number" inputMode="decimal" min={0} max={70} step={0.5}
                value={draft.experience_years} onChange={(e) => set("experience_years", e.target.value)} />
            </div>
          </div>
          <div className="k-subcard">
            <div className="k-subcard-head">
              <p className="k-step-label" style={{ margin: 0 }}>Certifications</p>
              <button type="button" className="k-btn k-btn-outline" onClick={() => set("certifications", [...draft.certifications, { name: "", expires_on: "" }])}>
                <Plus size={16} aria-hidden="true" />Add certification
              </button>
            </div>
            {draft.certifications.length === 0 && <p className="k-helper" style={{ margin: 0 }}>No certifications yet. Add TESDA NCs, safety trainings or licences.</p>}
            {draft.certifications.map((c, i) => (
              <div key={i} className="k-entry-row">
                <div className="k-field">
                  <label className="k-label" htmlFor={`c-n-${i}`}>Certification</label>
                  <input id={`c-n-${i}`} className="k-input" value={c.name} maxLength={120} placeholder="e.g. TESDA NC II Shielded Metal Arc Welding"
                    onChange={(e) => setDraft((d) => ({ ...d, certifications: d.certifications.map((x, j) => j === i ? { ...x, name: e.target.value } : x) }))} />
                </div>
                <div className="k-field">
                  <label className="k-label" htmlFor={`c-e-${i}`}>Expires (optional)</label>
                  <input id={`c-e-${i}`} className="k-input" type="date" value={c.expires_on}
                    onChange={(e) => setDraft((d) => ({ ...d, certifications: d.certifications.map((x, j) => j === i ? { ...x, expires_on: e.target.value } : x) }))} />
                </div>
                <div>
                  <button type="button" className="k-btn k-btn-danger-outline" onClick={() => set("certifications", draft.certifications.filter((_, j) => j !== i))}>
                    <Trash2 size={16} aria-hidden="true" />Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        </FormSection>

        <FormSection n={4} title="Availability" hint={<>Can they work now? {note("availability")}</>}>
          <div className="k-grid">
            <div className="k-field">
              <label className="k-label" htmlFor="w-avail">Status</label>
              <select id="w-avail" className="k-select" value={draft.availability} onChange={(e) => set("availability", e.target.value as Availability)}>
                {(Object.keys(availabilityLabel) as Availability[]).map((a) => <option key={a} value={a}>{availabilityLabel[a]}</option>)}
              </select>
            </div>
            <div className="k-field">
              <label className="k-label" htmlFor="w-from">Available from {note("available_from")}</label>
              <input id="w-from" className="k-input" type="date" value={draft.available_from} onChange={(e) => set("available_from", e.target.value)} />
            </div>
            <div className="k-field" style={{ justifyContent: "flex-end" }}>
              <label className="k-check">
                <input type="checkbox" checked={draft.confirm_availability} onChange={(e) => set("confirm_availability", e.target.checked)} />
                I confirmed this with the worker today
              </label>
            </div>
          </div>
        </FormSection>

        <FormSection n={5} title="Where they can work" hint="Places they’re happy to work, and whether they’ll travel.">
          <label className="k-check">
            <input type="checkbox" checked={draft.willing_to_travel} onChange={(e) => set("willing_to_travel", e.target.checked)} />
            Willing to travel to other areas
          </label>
          <div className="k-subcard">
            <div className="k-subcard-head">
              <p className="k-step-label" style={{ margin: 0 }}>Preferred work areas</p>
              <button type="button" className="k-btn k-btn-outline" onClick={() => set("areas", [...draft.areas, { province: "", city: "" }])}>
                <Plus size={16} aria-hidden="true" />Add area
              </button>
            </div>
            {draft.areas.length === 0 && <p className="k-helper" style={{ margin: 0 }}>No preferred areas yet. Add places where they’re happy to work.</p>}
            {draft.areas.map((a, i) => (
              <div key={i} className="k-grid" style={{ alignItems: "end" }}>
                <ProvinceCityFields
                  province={a.province}
                  city={a.city}
                  onChange={(place) => setDraft((d) => ({ ...d, areas: d.areas.map((x, j) => j === i ? place : x) }))}
                  provinceId={`a-p-${i}`}
                  cityId={`a-c-${i}`}
                  cityLabel="City or town (optional)"
                  layoutClassName="k-location-fields"
                />
                <div>
                  <button type="button" className="k-btn k-btn-danger-outline" onClick={() => set("areas", draft.areas.filter((_, j) => j !== i))}>
                    <Trash2 size={16} aria-hidden="true" />Remove area
                  </button>
                </div>
              </div>
            ))}
          </div>
        </FormSection>

        <FormSection n={6} title="Pay, tools and languages">
          <div className="k-grid">
            <div className="k-field">
              <label className="k-label" htmlFor="w-rate">Expected daily rate (₱)</label>
              <input id="w-rate" className="k-input" type="number" inputMode="numeric" min={0} max={100000} step={50}
                value={draft.daily_rate} onChange={(e) => set("daily_rate", e.target.value)} />
            </div>
            <div className="k-field" style={{ justifyContent: "flex-end" }}>
              <label className="k-check">
                <input type="checkbox" checked={draft.has_own_tools} onChange={(e) => set("has_own_tools", e.target.checked)} />
                Has own tools / PPE
              </label>
            </div>
          </div>
          <p className="k-step-label" style={{ margin: "4px 0 0" }}>Languages spoken</p>
          <div className="k-skill-pick" role="group" aria-label="Languages spoken">
            {[...COMMON_LANGUAGES, ...draft.languages.filter((l) => !COMMON_LANGUAGES.includes(l))].map((l) => (
              <button key={l} type="button" className="k-skill-chip" aria-pressed={draft.languages.includes(l)}
                onClick={() => setDraft((d) => ({ ...d, languages: d.languages.includes(l) ? d.languages.filter((x) => x !== l) : [...d.languages, l] }))}>{l}</button>
            ))}
          </div>
          <div className="k-entry-row" style={{ gridTemplateColumns: "minmax(0, 320px) auto" }}>
            <div className="k-field">
              <label className="k-label" htmlFor="w-lang-other">Another language</label>
              <input id="w-lang-other" className="k-input" value={langInput} maxLength={40} onChange={(e) => setLangInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addLanguage(); } }} />
            </div>
            <div>
              <button type="button" className="k-btn k-btn-outline" disabled={!langInput.trim()} onClick={addLanguage}>
                <Plus size={16} aria-hidden="true" />Add language
              </button>
            </div>
          </div>
        </FormSection>

        <FormSection n={7} title="Emergency contact">
          <div className="k-grid">
            <div className="k-field">
              <label className="k-label" htmlFor="w-ec-name">Name and relationship</label>
              <input id="w-ec-name" className="k-input" value={draft.emergency_contact_name} maxLength={160} placeholder="e.g. Maria Cruz (wife)"
                onChange={(e) => set("emergency_contact_name", e.target.value)} />
            </div>
            <div className="k-field">
              <label className="k-label" htmlFor="w-ec-phone">Emergency contact phone</label>
              <input id="w-ec-phone" className="k-input" type="tel" value={draft.emergency_contact_phone} maxLength={40}
                onChange={(e) => set("emergency_contact_phone", e.target.value)} />
            </div>
          </div>
        </FormSection>

        <FormSection n={8} title="Notes">
          <div className="k-field">
            <label className="k-label" htmlFor="w-notes">Notes {note("notes")}</label>
            <textarea id="w-notes" className="k-textarea" value={draft.notes} maxLength={4000} onChange={(e) => set("notes", e.target.value)} />
          </div>
        </FormSection>

        <Checklist items={checklist} />
        {!canSave && !saving && (
          <p className="k-still-needed" aria-live="polite" style={{ margin: 0 }}>
            Still needed: {checklist.slice(0, 2).filter((c) => !c.done).map((c) => c.label.toLowerCase()).join(", ")}
          </p>
        )}
      </div>
      <div className="k-form-actions">
        <button type="button" className="k-btn k-btn-outline" onClick={() => navigate(-1)}>Cancel</button>
        <button type="submit" className="k-btn k-btn-primary" disabled={!canSave}>
          {saving ? "Saving…" : editing ? "Save changes" : "Save worker"}
        </button>
      </div>
      <LeaveGuard blocker={blocker} />
    </form>
  );

  if (embedded) return aside ? <div className="k-split">{aside}{form}</div> : form;

  return (
    <>
      <PageHeader
        eyebrow="Workers"
        title={editing ? "Edit worker" : "Add worker"}
        description={editing ? workerName : "Name and one skill are enough to start. Add the rest when you have it."}
        back
      />
      {form}
    </>
  );
}
