import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus, SearchX, Tags, X } from "lucide-react";
import { SettingsHeader } from "@/features/settings/SettingsHeader";
import { ListLayout, PaneHead, PaneTools, SearchResults } from "@/features/settings/SettingsLists";
import { Notice } from "@/components/kova/Notice";
import { StatusPill } from "@/components/kova/StatusPill";
import { EmptyState } from "@/components/kova/EmptyState";
import { ConfirmDialog, InfoDialog } from "@/components/kova/Dialogs";
import { RequireRole } from "@/app/RequireAuth";
import { useScreenData } from "@/hooks/useScreenData";
import { friendlyError, must } from "@/lib/errors";
import { can } from "@/lib/roles";
import { SKILL_VIEWS, matchesSearch } from "@/lib/settingsViews";
import { db } from "@/lib/supabase";

interface Skill { id: string; label: string; active: boolean; aliases: string[]; workers: number }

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

type SkillStatus = "on" | "off" | "all";
const SKILL_STATUSES = [
  { value: "on", label: "In use" },
  { value: "off", label: "Turned off" },
  { value: "all", label: "All" },
] as const;

/** Settings → Skills, laid out like KOVA's Vehicles: views on the left, the open one on the right. */
function SkillDictionary() {
  const { data, error, loading, reload } = useScreenData(listSkills, []);
  const [params] = useSearchParams();
  const fromLink = Boolean(params.get("q"));
  const [selected, setSelected] = useState("all");
  const [search, setSearch] = useState(() => params.get("q") ?? "");
  const [status, setStatus] = useState<SkillStatus>(fromLink ? "all" : "on");
  const [searchAll, setSearchAll] = useState("");
  /** A view is open on its own (phones show the rail or the view). */
  const [open, setOpen] = useState(fromLink);
  const [notice, setNotice] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const skills = data ?? [];
  const editing = skills.find((s) => s.id === editId) ?? null;

  function pick(id: string, query = "") {
    setSelected(id);
    setSearch(query);
    setStatus(query ? "all" : "on");
    setSearchAll("");
    setOpen(true);
  }

  const view = SKILL_VIEWS.find((v) => v.id === selected) ?? SKILL_VIEWS[0];
  const term = search.trim().toLowerCase();
  const allTerm = searchAll.trim().toLowerCase();
  const matches = (s: Skill, t: string) => matchesSearch(t, s.label, ...s.aliases);
  // Turned off is a status of its own, so it has no status filter.
  const shownStatus = view.id === "off" ? "all" : status;
  const inView = skills.filter(view.test);
  const shown = inView.filter((s) => (shownStatus === "all" || (shownStatus === "on") === s.active) && matches(s, term));
  const activeCount = skills.filter((s) => s.active).length;
  const addButton = (
    <button type="button" className="k-btn k-btn-primary" onClick={() => setAdding(true)}><Plus size={18} aria-hidden="true" />Add skill</button>
  );

  return (
    <div className="settings-shell">
      <SettingsHeader />
      {(notice || error) && (
        <div className="k-stack" style={{ marginBottom: 18 }}>
          {notice && <Notice tone="success" onDismiss={() => setNotice(null)}>{notice}</Notice>}
          {error && <Notice tone="error" action={<button type="button" className="k-btn k-btn-outline" onClick={() => void reload()}>Try again</button>}>{data ? `Couldn’t refresh. Showing older data. ${error}` : error}</Notice>}
        </div>
      )}
      <ListLayout label="Skills" selected={selected} onSelect={(id) => pick(id)} search={searchAll} onSearch={setSearchAll}
        open={open || Boolean(allTerm)}
        items={SKILL_VIEWS.map((v) => {
          // A view counts skills in use; Turned off counts those turned off.
          const count = skills.filter((s) => (v.id === "off" || s.active) && v.test(s)).length;
          return { id: v.id, section: v.section, label: v.label, count, warn: Boolean(v.warn) && count > 0 };
        })}>
        {allTerm ? (
          <SearchResults term={searchAll.trim()} onBack={() => { setSearchAll(""); setOpen(false); }}
            hits={skills.filter((s) => matches(s, allTerm)).map((s) => ({
              key: s.id, title: s.label, detail: s.active ? `${s.workers} worker${s.workers === 1 ? "" : "s"}` : "Turned off",
              open: () => pick("all", s.label),
            }))} />
        ) : (
          <>
            <PaneHead title={view.label} about={view.about} onBack={() => setOpen(false)} action={view.id === "all" ? addButton : undefined} />
            {skills.length > 0 && (
              <PaneTools search={search} onSearch={setSearch} searchLabel="Search skills and words"
                status={view.id === "off" ? undefined : status} onStatus={setStatus} statuses={SKILL_STATUSES} />
            )}
            {!data && loading && <p className="k-helper" role="status" style={{ padding: 24, margin: 0 }}>Loading…</p>}
            {data && (!inView.length ? (
              <EmptyState icon={Tags} title={view.empty} action={view.id === "all" ? addButton : undefined}>
                {view.id === "all" ? "Add the skills workers can have." : "All clear."}
              </EmptyState>
            ) : !shown.length ? (
              <EmptyState icon={SearchX} title="Nothing matches"
                action={<button type="button" className="k-btn k-btn-outline" onClick={() => { setSearch(""); setStatus("all"); }}>Clear filters</button>}>
                No skills here match this search and status.
              </EmptyState>
            ) : (
              <div className="k-table-wrap">
                <table className="k-table k-table-compact">
                  <thead><tr><th scope="col">Skill</th><th scope="col">Workers</th><th scope="col">Parser words</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody>
                    {shown.map((s) => (
                      <tr key={s.id}>
                        <td data-label="Skill"><strong>{s.label}</strong></td>
                        <td data-label="Workers">{s.workers}</td>
                        <td data-label="Parser words">
                          {s.aliases.length
                            ? <span className="k-settings-tags">{s.aliases.map((a) => <span key={a} className="k-settings-tag">{a}</span>)}</span>
                            : <span className="k-helper">None yet</span>}
                        </td>
                        <td data-label="Status"><StatusPill status={s.active ? "In use" : "Turned off"} tone={s.active ? "active" : "neutral"} /></td>
                        <td data-label="Actions" style={{ textAlign: "right" }}>
                          <button type="button" className="k-btn k-btn-outline" aria-label={`Edit ${s.label}`} onClick={() => setEditId(s.id)}>Edit</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
            {skills.length > 0 && (
              <div className="k-panel-footer k-settings-foot">
                <span>{activeCount} in use · {skills.length - activeCount} turned off</span>
                <span>Skills are never deleted. Turn one off to stop it being chosen.</span>
              </div>
            )}
          </>
        )}
      </ListLayout>

      <AddSkillDialog open={adding} skills={skills} onClose={() => setAdding(false)}
        onAdded={async (label) => { setNotice(`${label} added. It now appears wherever a skill is chosen.`); await reload(); }} />
      {editing && (
        <EditSkillDialog key={editing.id} skill={editing} skills={skills} onClose={() => setEditId(null)}
          onChanged={async (message) => { setNotice(message); await reload(); }} />
      )}
    </div>
  );
}

function AddSkillDialog({ open, skills, onClose, onAdded }: {
  open: boolean; skills: Skill[]; onClose: () => void; onAdded: (label: string) => Promise<void>;
}) {
  const [newLabel, setNewLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => { if (!busy) { onClose(); setNewLabel(""); setError(null); } };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const label = cleanLabel(newLabel);
    if (!label || busy) return;
    if (label.length > 60) { setError("Keep skill names to 60 characters or fewer."); return; }
    const clash = skills.find((s) => s.label.toLowerCase() === label.toLowerCase());
    if (clash) { setError(`There’s already a skill called ${clash.label}${clash.active ? "" : " (turned off). Turn it back on instead"}.`); return; }
    setBusy(true);
    setError(null);
    try {
      must(await db().from("skills").insert({ label }));
      setBusy(false);
      setNewLabel("");
      onClose();
      await onAdded(label);
    } catch (err) {
      setError(skillError(err, skills, label));
      setBusy(false);
    }
  };

  return (
    <InfoDialog open={open} onOpenChange={(o) => { if (!o) close(); }} title="Add a skill"
      description="After adding, open the skill to add the words people use for it in messages (English or Filipino), so the parser can pick it up.">
      <form className="k-stack" onSubmit={(e) => void add(e)} noValidate>
        <div className="k-field">
          <label className="k-label" htmlFor="sk-new">Skill name</label>
          <input id="sk-new" className="k-input" value={newLabel} maxLength={60} placeholder="e.g. Glazier"
            aria-invalid={Boolean(error)} aria-describedby={error ? "sk-new-error" : undefined}
            onChange={(e) => { setNewLabel(e.target.value); setError(null); }} />
          {error && <p id="sk-new-error" className="k-field-error" role="alert" style={{ margin: 0 }}>{error}</p>}
        </div>
        <div className="k-form-actions" style={{ marginTop: 0 }}>
          <button type="button" className="k-btn k-btn-outline" disabled={busy} onClick={close}>Cancel</button>
          <button type="submit" className="k-btn k-btn-primary" disabled={!cleanLabel(newLabel) || busy}>{busy ? "Adding…" : "Add skill"}</button>
        </div>
      </form>
    </InfoDialog>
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
