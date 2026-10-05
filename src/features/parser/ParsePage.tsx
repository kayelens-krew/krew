import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { MessageSquareText } from "lucide-react";
import { PageHeader } from "@/components/kova/PageHeader";
import { Panel } from "@/components/kova/Panel";
import { Notice } from "@/components/kova/Notice";
import { RequireRole } from "@/app/RequireAuth";
import { friendlyError } from "@/lib/errors";
import { can } from "@/lib/roles";
import { formatDay, manilaDate } from "@/lib/time";
import { emptyDraft, listSkillAliases, type WorkerDraft } from "@/features/workers/api";
import { WorkerEditor } from "@/features/workers/WorkerEditor";
import { parseMessage, type ParseResult, type SkillAlias } from "./parse";

const FIELD_LABEL: Record<string, string> = {
  full_name: "Name", phone: "Phone", email: "Email", city: "City", province: "Province", skill_ids: "Skills",
  experience_years: "Experience", availability: "Availability", available_from: "Available from", general: "Message",
};

export function ParsePage() {
  return (
    <RequireRole allow={can.editWorkers}>
      <WorkerParser />
    </RequireRole>
  );
}

/** Builds the reviewable worker draft from a parse result. Unknown fields stay blank. */
export function draftFromParse(r: ParseResult): Partial<WorkerDraft> {
  const f = r.fields;
  return {
    ...emptyDraft(),
    full_name: f.full_name, phone: f.phone, email: f.email, city: f.city, province: f.province,
    experience_years: f.experience_years, skill_ids: f.skill_ids, primary_skill_id: f.skill_ids[0] ?? "",
    availability: f.availability || "available", available_from: f.available_from,
  };
}

/** Warnings beside the matching form fields. */
export function notesFromParse(r: ParseResult): Partial<Record<keyof WorkerDraft, string>> {
  const notes: Partial<Record<keyof WorkerDraft, string>> = {};
  for (const w of r.warnings) {
    const key = w.field === "general" ? null : (w.field as keyof WorkerDraft);
    if (key && !notes[key]) notes[key] = w.field === "available_from" || w.field === "availability" ? "Check" : "Missing or unclear";
  }
  return notes;
}

export function ParsedSource({ text, result }: { text: string; result: ParseResult }) {
  return (
    <Panel icon={MessageSquareText} title="Original message">
      <div className="k-stack">
        <p className="k-helper" style={{ margin: 0 }}>Message date {formatDay(result.messageDate)} · {result.version}</p>
        <pre className="k-source">{text}</pre>
        {result.dateInterpretation && (
          <Notice tone="warning">
            “{result.dateInterpretation.phrase}” was read as <strong>{formatDay(result.dateInterpretation.interpreted)}</strong>,
            counting from the message date {formatDay(result.dateInterpretation.messageDate)}. Check the Available from field.
          </Notice>
        )}
        {result.warnings.length > 0 && (
          <div>
            <p className="k-step-label" style={{ margin: "0 0 6px" }}>Check before saving</p>
            <ul className="k-activity">
              {result.warnings.map((w, i) => <li key={i}><strong>{FIELD_LABEL[w.field]}:</strong> {w.message}</li>)}
            </ul>
          </div>
        )}
        {Object.keys(result.evidence).length > 0 && (
          <div>
            <p className="k-step-label" style={{ margin: "0 0 6px" }}>Found in the message</p>
            <ul className="k-activity">
              {Object.entries(result.evidence).map(([k, v]) => (
                <li key={k}><strong>{FIELD_LABEL[k]}:</strong> “{v}”</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Panel>
  );
}

function WorkerParser() {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [messageDate, setMessageDate] = useState(manilaDate());
  const [aliases, setAliases] = useState<SkillAlias[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [result, setResult] = useState<{ text: string; parsed: ParseResult; n: number } | null>(null);

  useEffect(() => {
    listSkillAliases()
      .then((rows) => setAliases(rows.map((r) => ({ alias: r.alias, skill_id: r.skill_id, label: r.skills.label }))))
      .catch((e) => setLoadError(friendlyError(e)));
  }, []);

  const parse = () => {
    if (!aliases || !text.trim() || !messageDate) return;
    setParsing(true);
    try {
      // Runs entirely in the browser: nothing is sent anywhere until you save.
      setResult({ text, parsed: parseMessage(text, messageDate, aliases), n: (result?.n ?? 0) + 1 });
    } finally {
      setParsing(false);
    }
  };

  return (
    <div className="worker-editor">
      <PageHeader
        eyebrow="Workers"
        title="Parse a message"
        description="Paste one message from a worker. Review every field before saving."
        back="/workers"
      />
      {loadError && <div style={{ marginBottom: 20 }}><Notice tone="error">{loadError}</Notice></div>}

      {!result ? (
        <form className="k-form-card k-form-width" onSubmit={(e) => { e.preventDefault(); parse(); }}>
          <div className="k-stack">
            <div className="k-field">
              <label className="k-label" htmlFor="p-text">Message</label>
              <textarea id="p-text" className="k-textarea" style={{ minHeight: 180 }} maxLength={10000} value={text}
                placeholder="e.g. ako si Juan Dela Cruz, welder 5 yrs, taga Pasig, available agad 0917 123 4567"
                onChange={(e) => setText(e.target.value)} />
            </div>
            <div className="k-field" style={{ maxWidth: 260 }}>
              <label className="k-label" htmlFor="p-date">Date the message was sent</label>
              <input id="p-date" className="k-input" type="date" required value={messageDate} onChange={(e) => setMessageDate(e.target.value)} />
            </div>
            <p className="k-helper" style={{ margin: 0 }}>
              Words like “bukas” or “next Monday” are counted from this date. Parsing happens on this device; nothing is saved until you choose Save worker.
            </p>
          </div>
          <div className="k-form-actions">
            <button type="submit" className="k-btn k-btn-primary" disabled={!aliases || !text.trim() || !messageDate || parsing}>
              {parsing ? "Parsing…" : "Parse worker details"}
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="k-toolbar-row" style={{ marginBottom: 20 }}>
            <button type="button" className="k-btn k-btn-outline" onClick={() => setResult(null)}>Discard draft and start over</button>
          </div>
          <WorkerEditor
            key={result.n}
            embedded
            initial={draftFromParse(result.parsed)}
            fieldNotes={notesFromParse(result.parsed)}
            aside={<ParsedSource text={result.text} result={result.parsed} />}
            source={{
              original_text: result.text,
              message_date: result.parsed.messageDate,
              parser_version: result.parsed.version,
              evidence: result.parsed.evidence as Record<string, string>,
              warnings: result.parsed.warnings,
            }}
            onSaved={(id) => navigate(`/workers/${id}`, { state: { notice: "Worker added from the message." } })}
          />
        </>
      )}
    </div>
  );
}
