import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { PageHeader } from "@/components/kova/PageHeader";
import { Notice } from "@/components/kova/Notice";
import { Checklist, FormSection } from "@/components/kova/Steps";
import { LeaveGuard } from "@/components/kova/Dialogs";
import { RequireRole } from "@/app/RequireAuth";
import { useUnsavedChanges } from "@/hooks/useUnsavedChanges";
import { friendlyError } from "@/lib/errors";
import { can } from "@/lib/roles";
import { manilaDate } from "@/lib/time";
import { ProvinceCityFields } from "@/components/ProvinceCityFields";
import { listSkillAliases, listSkills, type SkillRef } from "@/features/workers/api";
import { ParsedSource } from "@/features/parser/ParsePage";
import { parseMessage, type ParseResult } from "@/features/parser/parse";
import { createApplication, emptyApplication, getApplication, updateApplication, type ApplicationDraft } from "./api";

export function ApplicationEditorPage() {
  return <RequireRole allow={can.manageApplications}><ApplicationForm /></RequireRole>;
}

export function ApplicationParsePage() {
  return <RequireRole allow={can.manageApplications}><ApplicationParser /></RequireRole>;
}

function ApplicationForm({ initial, aside, notes, parsed, text }: {
  initial?: ApplicationDraft; aside?: ReactNode; notes?: Partial<Record<keyof ApplicationDraft, string>>;
  parsed?: ParseResult; text?: string;
}) {
  const { id } = useParams();
  const navigate = useNavigate();
  const editing = Boolean(id);
  const [skills, setSkills] = useState<SkillRef[]>([]);
  const [draft, setDraft] = useState<ApplicationDraft>(initial ?? emptyApplication());
  const [baseline, setBaseline] = useState(JSON.stringify(emptyApplication()));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setSkills(await listSkills());
        if (editing && id) {
          const { app } = await getApplication(id);
          if (!app) throw Object.assign(new Error("This application no longer exists."), { code: "P0002" });
          if (app.status === "approved" || app.status === "rejected") throw Object.assign(new Error("Decided applications can’t be edited."), { code: "P0001" });
          const d: ApplicationDraft = {
            full_name: app.full_name, phone: app.phone ?? "", email: app.email ?? "", province: app.province ?? "", city: app.city ?? "",
            skill_ids: app.skill_ids, experience_years: app.experience_years?.toString() ?? "", willing_to_travel: app.willing_to_travel,
            available_from: app.available_from ?? "", availability_note: app.availability_note ?? "", notes: app.notes ?? "",
          };
          if (!cancelled) { setDraft(d); setBaseline(JSON.stringify(d)); }
        }
      } catch (e) {
        if (!cancelled) setError(friendlyError(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [editing, id]);

  const dirty = JSON.stringify(draft) !== baseline;
  const blocker = useUnsavedChanges(dirty && !saving);
  const set = <K extends keyof ApplicationDraft>(k: K, v: ApplicationDraft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const note = (k: keyof ApplicationDraft) => notes?.[k] && <span className="k-mark">{notes[k]}</span>;
  const checklist = [
    { label: "Name entered", done: Boolean(draft.full_name.trim()) },
    { label: "Phone or email", done: Boolean(draft.phone.trim() || draft.email.trim()) },
    { label: "At least one skill (needed to approve)", done: draft.skill_ids.length > 0 },
  ];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft.full_name.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      let savedId = id;
      if (editing && id) await updateApplication(id, draft);
      else savedId = await createApplication(draft, parsed && text ? {
        original_message: text, message_date: parsed.messageDate, parser_version: parsed.version, parser_warnings: parsed.warnings,
      } : undefined);
      setBaseline(JSON.stringify(draft));
      navigate(`/applications/${savedId}`, { state: { notice: editing ? "Application updated." : "Application added." } });
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p className="k-helper" role="status">Loading…</p>;

  const form = (
    <form className="k-form-card k-form-width" onSubmit={(e) => void submit(e)} noValidate>
      <div className="k-stack">
        {error && <Notice tone="error">{error}</Notice>}
        <FormSection n={1} title="Personal details" hint="Only the name is required.">
          <div className="k-grid">
            <div className="k-field k-span-all">
              <label className="k-label" htmlFor="ap-name">Full name (required) {note("full_name")}</label>
              <input id="ap-name" className="k-input" value={draft.full_name} maxLength={160} onChange={(e) => set("full_name", e.target.value)} />
            </div>
            <div className="k-field">
              <label className="k-label" htmlFor="ap-phone">Phone {note("phone")}</label>
              <input id="ap-phone" className="k-input" type="tel" value={draft.phone} maxLength={40} onChange={(e) => set("phone", e.target.value)} />
            </div>
            <div className="k-field">
              <label className="k-label" htmlFor="ap-email">Email {note("email")}</label>
              <input id="ap-email" className="k-input" type="email" value={draft.email} maxLength={254} onChange={(e) => set("email", e.target.value)} />
            </div>
          </div>
        </FormSection>

        <FormSection n={2} title="Where they live" hint="Pick the province first, then the city or town.">
          <div className="k-grid">
            <ProvinceCityFields
              province={draft.province}
              city={draft.city}
              onChange={(place) => setDraft((d) => ({ ...d, ...place }))}
              provinceId="ap-province"
              cityId="ap-city"
              provinceNote={note("province")}
              cityNote={note("city")}
              layoutClassName="k-location-fields"
            />
          </div>
        </FormSection>

        <FormSection n={3} title="Skills and experience" hint="Tap every skill they’re applying for. Needed before approving.">
          <p className="k-step-label" style={{ margin: 0 }}>Requested skills {note("skill_ids")}</p>
          <div className="k-skill-pick" role="group" aria-label="Requested skills">
            {skills.map((s) => (
              <button key={s.id} type="button" className="k-skill-chip" aria-pressed={draft.skill_ids.includes(s.id)}
                onClick={() => set("skill_ids", draft.skill_ids.includes(s.id) ? draft.skill_ids.filter((x) => x !== s.id) : [...draft.skill_ids, s.id])}>
                {s.label}
              </button>
            ))}
          </div>
          <div className="k-grid">
            <div className="k-field">
              <label className="k-label" htmlFor="ap-exp">Experience in years {note("experience_years")}</label>
              <input id="ap-exp" className="k-input" type="number" min={0} max={70} step={0.5} value={draft.experience_years} onChange={(e) => set("experience_years", e.target.value)} />
            </div>
          </div>
        </FormSection>

        <FormSection n={4} title="Availability" hint="When they can start, and whether they’ll travel.">
          <div className="k-grid">
            <div className="k-field">
              <label className="k-label" htmlFor="ap-from">Available from {note("available_from")}</label>
              <input id="ap-from" className="k-input" type="date" value={draft.available_from} onChange={(e) => set("available_from", e.target.value)} />
            </div>
            <div className="k-field">
              <label className="k-label" htmlFor="ap-anote">Availability note</label>
              <input id="ap-anote" className="k-input" value={draft.availability_note} maxLength={500} onChange={(e) => set("availability_note", e.target.value)} />
            </div>
            <div className="k-field" style={{ justifyContent: "flex-end" }}>
              <label className="k-check">
                <input type="checkbox" checked={draft.willing_to_travel} onChange={(e) => set("willing_to_travel", e.target.checked)} />
                Willing to travel
              </label>
            </div>
          </div>
        </FormSection>

        <FormSection n={5} title="Notes">
          <div className="k-field">
            <label className="k-label" htmlFor="ap-notes">Notes</label>
            <textarea id="ap-notes" className="k-textarea" value={draft.notes} maxLength={4000} onChange={(e) => set("notes", e.target.value)} />
          </div>
        </FormSection>
        <Checklist items={checklist} />
      </div>
      <div className="k-form-actions">
        <button type="button" className="k-btn k-btn-outline" onClick={() => navigate(-1)}>Cancel</button>
        <button type="submit" className="k-btn k-btn-primary" disabled={!draft.full_name.trim() || saving}>
          {saving ? "Saving…" : editing ? "Save changes" : "Save application"}
        </button>
      </div>
      <LeaveGuard blocker={blocker} />
    </form>
  );

  return (
    <div className="applications-shell">
      {!aside && (
        <PageHeader eyebrow="Recruitment" title={editing ? "Edit application" : "Add application"}
          description="Saved applications wait for Admin review." back />
      )}
      {aside ? <div className="k-split">{aside}{form}</div> : form}
    </div>
  );
}

function ApplicationParser() {
  const [text, setText] = useState("");
  const [messageDate, setMessageDate] = useState(manilaDate());
  const [aliases, setAliases] = useState<{ alias: string; skill_id: string; label: string }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ text: string; parsed: ParseResult; n: number } | null>(null);

  useEffect(() => {
    listSkillAliases()
      .then((rows) => setAliases(rows.map((r) => ({ alias: r.alias, skill_id: r.skill_id, label: r.skills.label }))))
      .catch((e) => setError(friendlyError(e)));
  }, []);

  if (result) {
    const f = result.parsed.fields;
    const notes: Partial<Record<keyof ApplicationDraft, string>> = {};
    for (const w of result.parsed.warnings) {
      const k = w.field as keyof ApplicationDraft;
      if (k in emptyApplication() && !notes[k]) notes[k] = "Missing or unclear";
    }
    return (
      <>
        <PageHeader eyebrow="Recruitment" title="Review application" description="Check every field against the original message." back="/applications" />
        <div className="k-toolbar-row" style={{ marginBottom: 20 }}>
          <button type="button" className="k-btn k-btn-outline" onClick={() => setResult(null)}>Discard draft and start over</button>
        </div>
        <ApplicationForm key={result.n} parsed={result.parsed} text={result.text} notes={notes}
          aside={<ParsedSource text={result.text} result={result.parsed} />}
          initial={{
            ...emptyApplication(), full_name: f.full_name, phone: f.phone, email: f.email, city: f.city, province: f.province,
            skill_ids: f.skill_ids, experience_years: f.experience_years, available_from: f.available_from,
            availability_note: f.availability === "unavailable" ? "Said they’re not available yet" : "",
          }} />
      </>
    );
  }

  return (
    <div className="applications-shell">
      <PageHeader eyebrow="Recruitment" title="Parse application" description="Paste one applicant’s message. Review every field before saving." back="/applications" />
      {error && <div style={{ marginBottom: 20 }}><Notice tone="error">{error}</Notice></div>}
      <form className="k-form-card k-form-width" onSubmit={(e) => {
        e.preventDefault();
        if (aliases && text.trim() && messageDate) setResult({ text, parsed: parseMessage(text, messageDate, aliases), n: (result as null | { n: number })?.n ?? 1 });
      }}>
        <div className="k-stack">
          <div className="k-field">
            <label className="k-label" htmlFor="pa-text">Message</label>
            <textarea id="pa-text" className="k-textarea" style={{ minHeight: 180 }} maxLength={10000} value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <div className="k-field" style={{ maxWidth: 260 }}>
            <label className="k-label" htmlFor="pa-date">Date the message was sent</label>
            <input id="pa-date" className="k-input" type="date" required value={messageDate} onChange={(e) => setMessageDate(e.target.value)} />
          </div>
        </div>
        <div className="k-form-actions">
          <button type="submit" className="k-btn k-btn-primary" disabled={!aliases || !text.trim() || !messageDate}>Parse application</button>
        </div>
      </form>
    </div>
  );
}
