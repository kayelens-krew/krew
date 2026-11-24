import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus, Tags, X } from "lucide-react";
import { SettingsHeader } from "@/features/settings/SettingsHeader";
import { Panel } from "@/components/kova/Panel";
import { Notice } from "@/components/kova/Notice";
import { StatusPill } from "@/components/kova/StatusPill";
import { EmptyState } from "@/components/kova/EmptyState";
import { ConfirmDialog, InfoDialog } from "@/components/kova/Dialogs";
import { RequireRole } from "@/app/RequireAuth";
import { useScreenData } from "@/hooks/useScreenData";
import { friendlyError, must } from "@/lib/errors";
import { can } from "@/lib/roles";
import { supabase } from "@/lib/supabase";

interface Skill { id: string; label: string; active: boolean; aliases: string[]; workers: number }

function db() {
  if (!supabase) throw new Error("Supabase is not configured");
  return supabase;
}

async function listSkills(): Promise<Skill[]> {
  return must(await db().from("skill_dictionary").select("id, label, active, aliases, workers").order("label")) as Skill[];
}

const cleanLabel = (v: string) => v.trim().replace(/\s+/g, " ");
/** The parser compares lowercase words, so aliases are stored that way. */
const cleanAlias = (v: string) => v.trim().replace(/\s+/g, " ").toLowerCase();

/** A readable reason, using what's on screen to name the clash. */
function skillError(e: unknown, skills: Skill[], label?: string, alias?: string): string {
  const err = e as { code?: string };
  if (err?.code === "23505") {
    if (alias) {
      const owner = skills.find((s) => s.aliases.includes(alias));
      return owner ? `“${alias}” is already a word for ${owner.label}.` : `“${alias}” is already used.`;
    }
    return `There’s already a skill called ${label ?? "that"}.`;
  }
  return friendlyError(e);
}

export function SkillsPage() {
  return <RequireRole allow={can.manageSkills}><SkillDictionary /></RequireRole>;
}

function SkillDictionary() {
  const { data, error, loading, reload } = useScreenData(listSkills, []);
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const [notice, setNotice] = useState<string | null>(null);
  const [newLabel, setNewLabel] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const skills = data ?? [];
  const editing = skills.find((s) => s.id === editId) ?? null;

  const needle = q.trim().toLowerCase();
  const rows = skills.filter((s) => !needle || s.label.toLowerCase().includes(needle) || s.aliases.some((a) => a.includes(needle)));
  const activeCount = skills.filter((s) => s.active).length;

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const label = cleanLabel(newLabel);
    if (!label || adding) return;
    if (label.length > 60) { setAddError("Keep skill names to 60 characters or fewer."); return; }
    const clash = skills.find((s) => s.label.toLowerCase() === label.toLowerCase());
    if (clash) { setAddError(`There’s already a skill called ${clash.label}${clash.active ? "" : " (turned off). Turn it back on instead"}.`); return; }
    setAdding(true);
    setAddError(null);
    try {
      must(await db().from("skills").insert({ label }));
      setNewLabel("");
      setNotice(`${label} added. It now appears wherever a skill is chosen.`);
      await reload();
    } catch (err) {
      setAddError(skillError(err, skills, label));
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="settings-shell">
      <SettingsHeader />
      <div className="k-stack" style={{ marginBottom: 20 }}>
        <p className="k-helper" style={{ margin: 0 }}>The skills workers can have, and the words the message parser recognizes for each.</p>
        {notice && <Notice tone="success" onDismiss={() => setNotice(null)}>{notice}</Notice>}
        {error && <Notice tone="error" action={<button type="button" className="k-btn k-btn-outline" onClick={() => void reload()}>Try again</button>}>{data ? `Couldn’t refresh. Showing older data. ${error}` : error}</Notice>}
      </div>

      <div className="k-stack" style={{ gap: 24 }}>
        <Panel icon={Plus} title="Add a skill">
          <form className="k-stack" onSubmit={(e) => void add(e)} noValidate>
            <div className="k-toolbar-row" style={{ alignItems: "flex-end" }}>
              <div className="k-field" style={{ flex: "1 1 260px", maxWidth: 420 }}>
                <label className="k-label" htmlFor="sk-new">Skill name</label>
                <input id="sk-new" className="k-input" value={newLabel} maxLength={60} placeholder="e.g. Glazier"
                  aria-invalid={Boolean(addError)} aria-describedby={addError ? "sk-new-error" : undefined}
                  onChange={(e) => { setNewLabel(e.target.value); setAddError(null); }} />
              </div>
              <button type="submit" className="k-btn k-btn-primary" disabled={!cleanLabel(newLabel) || adding}>
                {adding ? "Adding…" : "Add skill"}
              </button>
            </div>
            {addError && <p id="sk-new-error" className="k-field-error" role="alert" style={{ margin: 0 }}>{addError}</p>}
            <p className="k-helper" style={{ margin: 0 }}>After adding, open the skill to add the words people use for it in messages (English or Filipino), so the parser can pick it up.</p>
          </form>
        </Panel>

        <Panel icon={Tags} title="Skills" count={data ? activeCount : undefined} padded={false}>
          <div className="k-filters">
            <div className="k-field">
              <label className="k-label" htmlFor="sk-q">Skill or word</label>
              <input id="sk-q" className="k-input" type="search" value={q}
                onChange={(e) => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })} />
            </div>
          </div>
          {!data && loading && <p className="k-helper" role="status" style={{ padding: 25 }}>Loading…</p>}
          {data && rows.length === 0 && <EmptyState icon={Tags} title="No skills match">Try another name or word.</EmptyState>}
          {rows.length > 0 && (
            <div className="k-table-wrap">
              <table className="k-table">
                <thead><tr><th scope="col">Skill</th><th scope="col">Workers</th><th scope="col">Words the parser recognizes</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {rows.map((s) => (
                    <tr key={s.id}>
                      <td data-label="Skill"><strong>{s.label}</strong></td>
                      <td data-label="Workers">{s.workers}</td>
                      <td data-label="Words the parser recognizes">
                        {s.aliases.length
                          ? <span className="k-skills">{s.aliases.map((a) => <span key={a} className="k-badge">{a}</span>)}</span>
                          : <span className="k-helper">None yet</span>}
                      </td>
                      <td data-label="Status"><StatusPill status={s.active ? "In use" : "Turned off"} tone={s.active ? "active" : "neutral"} /></td>
                      <td data-label="Actions">
                        <button type="button" className="k-btn k-btn-outline" aria-label={`Edit ${s.label}`} onClick={() => setEditId(s.id)}>Edit</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>

      {editing && (
        <EditSkillDialog key={editing.id} skill={editing} skills={skills} onClose={() => setEditId(null)}
          onChanged={async (message) => { setNotice(message); await reload(); }} />
      )}
    </div>
  );
}

function EditSkillDialog({ skill, skills, onClose, onChanged }: {
  skill: Skill; skills: Skill[]; onClose: () => void; onChanged: (message: string) => Promise<void>;
}) {
  const [label, setLabel] = useState(skill.label);
  const [alias, setAlias] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmOff, setConfirmOff] = useState(false);

  const run = async (key: string, fn: () => Promise<string>) => {
    setBusy(key);
    setError(null);
    try { await onChanged(await fn()); }
    catch (e) { setError(e instanceof Error && !(e as { code?: string }).code ? e.message : skillError(e, skills, cleanLabel(label), cleanAlias(alias))); }
    finally { setBusy(null); }
  };

  const rename = () => run("rename", async () => {
    const next = cleanLabel(label);
    if (!next) throw new Error("Enter a skill name.");
    if (next.length > 60) throw new Error("Keep skill names to 60 characters or fewer.");
    const clash = skills.find((s) => s.id !== skill.id && s.label.toLowerCase() === next.toLowerCase());
    if (clash) throw new Error(`There’s already a skill called ${clash.label}.`);
    must(await db().from("skills").update({ label: next }).eq("id", skill.id));
    return `Renamed ${skill.label} to ${next}. Workers who have it show the new name.`;
  });

  const addAlias = () => run("alias", async () => {
    const word = cleanAlias(alias);
    if (!word) throw new Error("Enter a word.");
    if (word.length > 60) throw new Error("Keep words to 60 characters or fewer.");
    const owner = skills.find((s) => s.aliases.includes(word));
    if (owner) throw new Error(owner.id === skill.id ? `“${word}” is already listed.` : `“${word}” is already a word for ${owner.label}.`);
    must(await db().from("skill_aliases").insert({ skill_id: skill.id, alias: word }));
    setAlias("");
    return `The parser now reads “${word}” as ${skill.label}.`;
  });

  const removeAlias = (word: string) => run(`rm-${word}`, async () => {
    must(await db().from("skill_aliases").delete().eq("skill_id", skill.id).eq("alias", word));
    return `Removed “${word}” from ${skill.label}.`;
  });

  const setActive = (active: boolean) => run("active", async () => {
    must(await db().from("skills").update({ active }).eq("id", skill.id));
    return active
      ? `${skill.label} is back on and can be chosen again.`
      : `${skill.label} is turned off. Workers who have it keep it on their profile.`;
  });

  const renamed = cleanLabel(label) !== skill.label;

  return (
    <>
      <InfoDialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }} title={`Edit ${skill.label}`}
        description={`${skill.workers} current worker${skill.workers === 1 ? " has" : "s have"} this skill.`}
        footer={<>
          {skill.active
            ? <button type="button" className="k-btn k-btn-danger-outline" disabled={Boolean(busy)} onClick={() => setConfirmOff(true)}>Turn off skill</button>
            : <button type="button" className="k-btn k-btn-outline" disabled={Boolean(busy)} onClick={() => void setActive(true)}>{busy === "active" ? "Turning on…" : "Turn skill back on"}</button>}
          <button type="button" className="k-btn k-btn-primary" disabled={Boolean(busy)} onClick={onClose}>Done</button>
        </>}>
        {error && <Notice tone="error">{error}</Notice>}
        <form className="k-stack" onSubmit={(e) => { e.preventDefault(); if (renamed) void rename(); }}>
          <div className="k-toolbar-row" style={{ alignItems: "flex-end" }}>
            <div className="k-field" style={{ flex: "1 1 220px" }}>
              <label className="k-label" htmlFor="sk-label">Skill name</label>
              <input id="sk-label" className="k-input" value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} />
            </div>
            <button type="submit" className="k-btn k-btn-outline" disabled={!renamed || !cleanLabel(label) || Boolean(busy)}>
              {busy === "rename" ? "Saving…" : "Save name"}
            </button>
          </div>
        </form>
        <div className="k-stack" style={{ gap: 10 }}>
          <span className="k-label" id="sk-words">Words the parser recognizes</span>
          {skill.aliases.length === 0 ? <p className="k-helper" style={{ margin: 0 }}>None yet.</p> : (
            <ul className="k-skills" aria-labelledby="sk-words" style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {skill.aliases.map((a) => (
                <li key={a} className="k-badge">
                  {a}
                  <button type="button" className="k-badge-remove" aria-label={`Remove “${a}”`} disabled={Boolean(busy)}
                    onClick={() => void removeAlias(a)}><X size={12} aria-hidden="true" /></button>
                </li>
              ))}
            </ul>
          )}
          <form className="k-toolbar-row" style={{ alignItems: "flex-end" }} onSubmit={(e) => { e.preventDefault(); void addAlias(); }}>
            <div className="k-field" style={{ flex: "1 1 220px" }}>
              <label className="k-label" htmlFor="sk-alias">Add a word</label>
              <input id="sk-alias" className="k-input" value={alias} maxLength={60} placeholder="e.g. karpintero"
                onChange={(e) => setAlias(e.target.value)} />
            </div>
            <button type="submit" className="k-btn k-btn-outline" disabled={!cleanAlias(alias) || Boolean(busy)}>
              {busy === "alias" ? "Adding…" : "Add word"}
            </button>
          </form>
          <p className="k-helper" style={{ margin: 0 }}>Words are saved in lowercase. Each word can belong to one skill only.</p>
        </div>
      </InfoDialog>
      <ConfirmDialog open={confirmOff} onOpenChange={setConfirmOff} title={`Turn off ${skill.label}?`}
        cancelLabel="Keep it on" confirmLabel="Turn off skill" busyLabel="Turning off…" danger
        onConfirm={async () => { await setActive(false); }}>
        It disappears from skill pickers, searches and the message parser. {skill.workers} current worker{skill.workers === 1 ? " keeps" : "s keep"} it on their profile, and you can turn it back on any time.
      </ConfirmDialog>
    </>
  );
}
