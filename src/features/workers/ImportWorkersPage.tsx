import { useMemo, useState, type ChangeEvent } from "react";
import { Link } from "react-router-dom";
import { Download, FileUp, TableProperties } from "lucide-react";
import { PageHeader } from "@/components/kova/PageHeader";
import { Panel } from "@/components/kova/Panel";
import { Notice } from "@/components/kova/Notice";
import { StatusPill } from "@/components/kova/StatusPill";
import { RequireRole } from "@/app/RequireAuth";
import { useScreenData } from "@/hooks/useScreenData";
import { friendlyError } from "@/lib/errors";
import { can } from "@/lib/roles";
import { findDuplicates, listSkillAliases, listSkills, saveWorker } from "./api";
import { buildRows, fieldLabel, mapHeaders, MAX_IMPORT_ROWS, parseTable, repeatsInFile, type Field, type ImportRow, type Mapping } from "./importWorkers";

export function ImportWorkersPage() {
  return <RequireRole allow={can.editWorkers}><ImportWorkers /></RequireRole>;
}

async function loadDictionary() {
  const [skills, aliases] = await Promise.all([listSkills(), listSkillAliases()]);
  return { skills, aliases: aliases.map((a) => ({ alias: a.alias, skill_id: a.skill_id })) };
}

/** Existing workers that look the same (name, phone or email), checked a few rows at a time. */
async function checkExisting(rows: ImportRow[], onProgress: (done: number) => void) {
  const found = new Map<number, string>();
  let done = 0;
  const queue = [...rows];
  const worker = async () => {
    for (let r = queue.shift(); r; r = queue.shift()) {
      const hits = await findDuplicates(r.draft.full_name, r.draft.phone, r.draft.email);
      if (hits.length) found.set(r.line, `${hits[0].full_name} (${hits[0].reason})`);
      onProgress(++done);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return found;
}

/** A small example list to fill in: opens in Excel or Google Sheets, then save it as CSV. */
const SAMPLE_CSV = [
  "Name,Phone,Email,City,Province,Skills,Experience",
  "Juan Dela Cruz,0917 000 1111,,Capas,Tarlac,\"Mason, Carpenter\",5",
  "Maria Santos,0918 222 3333,maria@example.com,Dagupan City,Pangasinan,Electrician,3",
].join("\r\n");

function downloadSample() {
  const url = URL.createObjectURL(new Blob([SAMPLE_CSV + "\r\n"], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "krew-workers-sample.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type Stage = "input" | "checking" | "review" | "importing" | "done";

type Parsed =
  | { ok: false; problem: string }
  | { ok: true; rows: ImportRow[]; mapping: Mapping; repeats: Set<number> };

function ImportWorkers() {
  const { data: dict, error: dictError } = useScreenData(loadDictionary, []);
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>("input");
  const [progress, setProgress] = useState(0);
  const [existing, setExisting] = useState<Map<number, string>>(new Map());
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [results, setResults] = useState<{ added: number; failed: { line: number; name: string; reason: string }[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const parsed = useMemo((): Parsed | null => {
    if (!dict || !text.trim()) return null;
    const table = parseTable(text);
    if (table.length < 2) return { ok: false, problem: "Include the header row and at least one worker." };
    const [headers, ...body] = table;
    if (body.length > MAX_IMPORT_ROWS) return { ok: false, problem: `Import at most ${MAX_IMPORT_ROWS} workers at a time. Split the sheet into smaller parts.` };
    const mapping = mapHeaders(headers);
    if (mapping.columns.full_name === undefined || mapping.columns.skills === undefined) {
      return { ok: false, problem: `KREW needs a “Name” column and a “Skills” column. Found: ${headers.filter(Boolean).join(", ") || "no headers"}.` };
    }
    const rows = buildRows(body, mapping, dict.skills, dict.aliases);
    return { ok: true, rows, mapping, repeats: repeatsInFile(rows) };
  }, [dict, text]);

  const rows = parsed?.ok ? parsed.rows : [];
  const importable = rows.filter((r) => r.errors.length === 0);
  const selected = importable.filter((r) => picked.has(r.line));

  const readFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (/\.xlsx?$/i.test(file.name)) {
      setError("That’s an Excel file. In Excel, choose File → Save As → CSV, or select the cells and paste them below.");
      return;
    }
    if (file.size > 5_000_000) { setError("That file is too big. Import at most 500 workers at a time."); return; }
    setError(null);
    setFileName(file.name);
    setText(await file.text());
    setStage("input");
  };

  const check = async () => {
    if (!parsed?.ok) return;
    setStage("checking");
    setProgress(0);
    setError(null);
    try {
      const found = await checkExisting(importable, setProgress);
      setExisting(found);
      // Everything that can be imported is ticked, except likely duplicates.
      setPicked(new Set(importable.filter((r) => !found.has(r.line) && !parsed.repeats.has(r.line)).map((r) => r.line)));
      setStage("review");
    } catch (e) {
      setError(friendlyError(e));
      setStage("input");
    }
  };

  const runImport = async () => {
    setStage("importing");
    setProgress(0);
    const failed: { line: number; name: string; reason: string }[] = [];
    let added = 0;
    for (const r of selected) {
      try {
        await saveWorker(r.draft);
        added++;
      } catch (e) {
        failed.push({ line: r.line, name: r.draft.full_name, reason: friendlyError(e) });
      }
      setProgress(added + failed.length);
    }
    setResults({ added, failed });
    setStage("done");
  };

  const reset = () => { setText(""); setFileName(null); setStage("input"); setResults(null); setPicked(new Set()); setExisting(new Map()); setError(null); };
  const toggle = (line: number, on: boolean) => setPicked((s) => { const n = new Set(s); if (on) n.add(line); else n.delete(line); return n; });
  const recognised = parsed?.ok
    ? (Object.keys(parsed.mapping.columns) as Field[]).map((f) => fieldLabel[f]) : [];

  return (
    <div className="settings-shell">
      <PageHeader eyebrow="Workers" title="Import workers" back="/workers"
        description="Add many workers at once from a spreadsheet: a CSV file, or cells copied from Excel or Google Sheets." />
      <div className="k-stack" style={{ marginBottom: 20 }}>
        {dictError && <Notice tone="error">{dictError}</Notice>}
        {error && <Notice tone="error" onDismiss={() => setError(null)}>{error}</Notice>}
      </div>

      {stage === "done" && results && (
        <Panel title="Import finished">
          <div className="k-stack">
            <Notice tone={results.failed.length ? "warning" : "success"}>
              Added {results.added} worker{results.added === 1 ? "" : "s"}.{results.failed.length ? ` ${results.failed.length} couldn’t be added:` : ""}
            </Notice>
            {results.failed.length > 0 && (
              <ul className="k-activity">
                {results.failed.map((f) => <li key={f.line}>Row {f.line}, {f.name || "no name"}: {f.reason}</li>)}
              </ul>
            )}
            <p className="k-helper" style={{ margin: 0 }}>Imported workers show “Needs confirmation” until someone checks their availability.</p>
            <div className="k-toolbar-row">
              <Link to="/workers" className="k-btn k-btn-primary">Go to Workers</Link>
              <button type="button" className="k-btn k-btn-outline" onClick={reset}>Import more</button>
            </div>
          </div>
        </Panel>
      )}

      {stage !== "done" && (
        <Panel icon={FileUp} title="1. Your spreadsheet">
          <div className="k-stack">
            <p className="k-helper" style={{ margin: 0 }}>
              The first row must be the column names. KREW needs <strong>Name</strong> and <strong>Skills</strong> and also reads Phone, Email, City, Province,
              Experience, Availability, Available from, Daily rate, Own tools, Willing to travel, Languages, Certifications, Emergency contact and Notes.
              Separate several skills with commas or semicolons. A file exported from Reports imports as it is.
            </p>
            <div className="k-toolbar-row">
              <label className="k-btn k-btn-outline" style={{ cursor: "pointer" }}>
                <FileUp size={18} aria-hidden="true" />Choose a CSV file
                <input type="file" accept=".csv,.tsv,.txt,text/csv,.xlsx,.xls" className="sr-only" onChange={(e) => void readFile(e)} disabled={stage === "checking" || stage === "importing"} />
              </label>
              <button type="button" className="k-btn k-btn-ghost" onClick={downloadSample}>
                <Download size={18} aria-hidden="true" />Download a sample file
              </button>
              {fileName && <span className="k-helper">{fileName}</span>}
            </div>
            <div className="k-field">
              <label className="k-label" htmlFor="imp-text">Or paste the cells here</label>
              <textarea id="imp-text" className="k-textarea" rows={6} value={text} spellCheck={false} disabled={stage === "checking" || stage === "importing"}
                placeholder={"Name\tPhone\tCity\tSkills\nJuan Dela Cruz\t0917 000 1111\tCapas\tMason, Carpenter"}
                onChange={(e) => { setText(e.target.value); setFileName(null); setStage("input"); }} />
            </div>
            {parsed && !parsed.ok && <p className="k-field-error" role="alert" style={{ margin: 0 }}>{parsed.problem}</p>}
            {parsed?.ok && (
              <p className="k-helper" style={{ margin: 0 }}>
                {rows.length} row{rows.length === 1 ? "" : "s"}. Reading: {recognised.join(", ")}.
                {parsed.mapping.ignored.length > 0 && ` Not used: ${parsed.mapping.ignored.join(", ")}.`}
              </p>
            )}
            {stage === "input" && (
              <div><button type="button" className="k-btn k-btn-primary" disabled={!parsed?.ok || importable.length === 0} onClick={() => void check()}>
                Check {importable.length || ""} worker{importable.length === 1 ? "" : "s"}
              </button></div>
            )}
            {stage === "checking" && <p className="k-helper" role="status" style={{ margin: 0 }}>Checking for workers already in KREW… {progress} of {importable.length}</p>}
          </div>
        </Panel>
      )}

      {(stage === "review" || stage === "importing") && (
        <div style={{ marginTop: 20 }}>
          <Panel icon={TableProperties} title="2. Check and import" count={rows.length} padded={false}
            tools={stage === "review" && (
              <button type="button" className="k-btn k-btn-primary" disabled={selected.length === 0} onClick={() => void runImport()}>
                Import {selected.length} worker{selected.length === 1 ? "" : "s"}
              </button>
            )}>
            {stage === "importing" && <div style={{ padding: "12px 20px" }}><p className="k-helper" role="status" style={{ margin: 0 }}>Adding workers… {progress} of {selected.length}. Keep this page open.</p></div>}
            <div className="k-table-wrap">
              <table className="k-table">
                <thead><tr><th scope="col">Import</th><th scope="col">Worker</th><th scope="col">Skills and place</th><th scope="col">Check</th></tr></thead>
                <tbody>
                  {rows.map((r) => {
                    const dup = existing.get(r.line);
                    const repeat = parsed?.ok && parsed.repeats.has(r.line);
                    const skillNames = r.draft.skill_ids.map((id) => dict?.skills.find((s) => s.id === id)?.label).filter(Boolean).join(", ");
                    return (
                      <tr key={r.line}>
                        <td data-label="Import">
                          {r.errors.length === 0 ? (
                            <label className="k-check">
                              <input type="checkbox" checked={picked.has(r.line)} disabled={stage === "importing"}
                                onChange={(e) => toggle(r.line, e.target.checked)} />
                              <span className="sr-only">Import row {r.line}, {r.draft.full_name}</span>
                              Row {r.line}
                            </label>
                          ) : <span className="k-helper">Row {r.line}</span>}
                        </td>
                        <td data-label="Worker">
                          <span><strong>{r.draft.full_name || "No name"}</strong>
                            <span className="k-cell-sub">{[r.draft.phone, r.draft.email].filter(Boolean).join(" · ") || "No contact details"}</span></span>
                        </td>
                        <td data-label="Skills and place">
                          <span>{skillNames || "—"}<span className="k-cell-sub">{[r.draft.city, r.draft.province].filter(Boolean).join(", ") || "Location not recorded"}</span></span>
                        </td>
                        <td data-label="Check">
                          <span style={{ display: "grid", gap: 4, justifyItems: "start" }}>
                            {r.errors.length > 0 && <StatusPill status={r.errors.join("; ")} tone="error" />}
                            {r.errors.length === 0 && dup && <StatusPill status={`Already in KREW? ${dup}`} tone="warning" />}
                            {r.errors.length === 0 && !dup && repeat && <StatusPill status="Same as an earlier row" tone="warning" />}
                            {r.errors.length === 0 && !dup && !repeat && <StatusPill status="Ready" tone="success" />}
                            {r.warnings.map((w) => <span key={w} className="k-cell-sub">{w}</span>)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
          <p className="k-helper" style={{ marginTop: 12 }}>
            Rows that might already be in KREW start unticked: open Workers to compare, or tick them to add them anyway.
            Rows marked in red can’t be imported; fix them in the spreadsheet and paste again.
          </p>
        </div>
      )}
    </div>
  );
}
