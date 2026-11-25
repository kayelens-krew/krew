import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, Copy, ExternalLink, Link2, Plus } from "lucide-react";
import { PageHeader } from "@/components/kova/PageHeader";
import { Panel } from "@/components/kova/Panel";
import { Notice } from "@/components/kova/Notice";
import { StatusPill } from "@/components/kova/StatusPill";
import { useScreenData } from "@/hooks/useScreenData";
import { useRole } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { can } from "@/lib/roles";
import { formatDate } from "@/lib/time";
import { listProjects } from "@/features/operations/api";
import { applyUrl, createApplyLink, listApplyLinks, setApplyLinkActive, type ApplyLink } from "./api";

async function copy(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

/** One link: its name, where it points, how many applied, and Copy / Open / Turn off. */
function LinkRow({ l, canEdit, onChange, onError }: { l: ApplyLink; canEdit: boolean; onChange: () => Promise<void>; onError: (m: string) => void }) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const url = applyUrl(l.token);
  return (
    <li className="k-apply-link">
      <div className="k-apply-link-head">
        <strong>{l.label}</strong>
        <StatusPill status={l.active ? "Open" : "Off"} tone={l.active ? "success" : "neutral"} />
      </div>
      <p className="k-meta" style={{ margin: 0 }}>
        <span>{l.projects ? `For ${l.projects.name}` : "Any work"}</span>
        <span>{l.applications === 1 ? "1 application" : `${l.applications} applications`}</span>
        <span>Made {formatDate(new Date(l.created_at))}</span>
      </p>
      {l.active && <input className="k-input k-apply-link-url" readOnly value={url} aria-label={`Link for ${l.label}`} onFocus={(e) => e.target.select()} />}
      <div className="k-toolbar-row">
        {l.active && (
          <button type="button" className="k-btn k-btn-primary" onClick={async () => { if (await copy(url)) { setCopied(true); setTimeout(() => setCopied(false), 2000); } else onError("Couldn’t copy. Select the link and copy it yourself."); }}>
            {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}{copied ? "Copied" : "Copy link"}
          </button>
        )}
        {l.active && <a className="k-btn k-btn-outline" href={url} target="_blank" rel="noopener"><ExternalLink size={16} aria-hidden="true" />Open</a>}
        {canEdit && (
          <button type="button" className={l.active ? "k-btn-text-danger" : "k-btn k-btn-outline"} disabled={busy}
            onClick={async () => { setBusy(true); try { await setApplyLinkActive(l.id, !l.active); await onChange(); } catch (e) { onError(friendlyError(e)); } finally { setBusy(false); } }}>
            {busy ? "Saving…" : l.active ? "Turn off" : "Turn on again"}
          </button>
        )}
      </div>
    </li>
  );
}

/**
 * Apply links for one project (on its page) or for everything (Applications → Apply links).
 * `canEdit` hides the make / turn-off controls; the database checks the same rule.
 */
export function ApplyLinksPanel({ projectId, projectName, canEdit, projects }: {
  projectId?: string; projectName?: string; canEdit: boolean; projects?: { id: string; name: string }[];
}) {
  const { data, error, reload } = useScreenData(() => listApplyLinks(projectId), [projectId]);
  const [label, setLabel] = useState("");
  const [forProject, setForProject] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const make = async () => {
    if (!label.trim() || busy) return;
    setBusy(true);
    setActionError(null);
    try {
      const made = await createApplyLink(label, projectId ?? (forProject || null));
      const copied = await copy(applyUrl(made.token));
      setLabel("");
      setNotice(copied ? "Link made and copied. Paste it in your post or group chat." : "Link made. Copy it below.");
      await reload();
    } catch (e) {
      setActionError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel icon={Link2} title="Apply links" count={data?.filter((l) => l.active).length}>
      <div className="k-stack">
        <p className="k-helper" style={{ margin: 0 }}>
          {projectName
            ? `Post a link so workers can apply for ${projectName} from their phone. No account needed; you review each application before anyone is added.`
            : "Post a link on Facebook or in a group chat so workers can apply from their phone. No account needed; you review each application before anyone is added."}
        </p>
        {notice && <Notice tone="success" onDismiss={() => setNotice(null)}>{notice}</Notice>}
        {(actionError || error) && <Notice tone="error">{actionError ?? error}</Notice>}
        {canEdit && (
          <form className="k-toolbar-row" style={{ alignItems: "flex-end" }} onSubmit={(e) => { e.preventDefault(); void make(); }}>
            <div className="k-field" style={{ flex: "1 1 220px" }}>
              <label className="k-label" htmlFor={`al-label-${projectId ?? "all"}`}>Name for this link</label>
              <input id={`al-label-${projectId ?? "all"}`} className="k-input" value={label} maxLength={120}
                placeholder="e.g. Facebook post, Nov 2026" onChange={(e) => setLabel(e.target.value)} />
            </div>
            {!projectId && projects && (
              <div className="k-field" style={{ flex: "1 1 200px" }}>
                <label className="k-label" htmlFor="al-project">For</label>
                <select id="al-project" className="k-select" value={forProject} onChange={(e) => setForProject(e.target.value)}>
                  <option value="">Any work</option>
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
            )}
            <button type="submit" className="k-btn k-btn-primary" disabled={!label.trim() || busy}>
              <Plus size={16} aria-hidden="true" />{busy ? "Making…" : "Make link"}
            </button>
          </form>
        )}
        {data && data.length === 0 && <p className="k-helper" style={{ margin: 0 }}>No links yet.</p>}
        {data && data.length > 0 && (
          <ul className="k-apply-links">
            {data.map((l) => <LinkRow key={l.id} l={l} canEdit={canEdit} onChange={reload} onError={setActionError} />)}
          </ul>
        )}
      </div>
    </Panel>
  );
}

/** Applications → Apply links: every link, and a new one for any work or any open project. */
export function ApplyLinksPage() {
  const role = useRole();
  const admin = can.manageApplications(role);
  const { data } = useScreenData(async () => (admin ? listProjects(false) : []), [admin]);
  const open = (data ?? []).filter((p) => p.status !== "completed").map((p) => ({ id: p.id, name: p.name }));
  return (
    <div className="applications-shell">
      <PageHeader eyebrow="Recruitment" title="Apply links" back="/applications"
        description="Links workers open to apply. What they send arrives under Applications as New." />
      <div className="k-form-width">
        <ApplyLinksPanel canEdit={admin} projects={open} />
        {!admin && <p className="k-helper">Deployers can make a link for their own projects on the project’s page. <Link to="/projects">Go to projects</Link></p>}
      </div>
    </div>
  );
}
