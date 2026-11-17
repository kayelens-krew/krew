import { useState } from "react";
import { UserMinus, Users } from "lucide-react";
import { Panel } from "@/components/kova/Panel";
import { useScreenData } from "@/hooks/useScreenData";
import { friendlyError } from "@/lib/errors";
import {
  addProjectDeployer, getProjectTeam, listTeamCandidates, removeProjectDeployer, setProjectOwner, type Project,
} from "./api";

const nameOf = (c: { display_name: string; email: string }) => c.display_name.trim() || c.email.split("@")[0];

/**
 * Who owns the project (requests workers) and who deploys to it (assigns workers).
 * Everyone sees the names; only an Admin changes them.
 */
export function ProjectTeam({ project, admin, onDone, onError }: {
  project: Project; admin: boolean; onDone: (message: string) => Promise<void>; onError: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [newDeployer, setNewDeployer] = useState("");
  const editable = admin && !project.archived_at;
  const { data } = useScreenData(async () => {
    const [team, candidates] = await Promise.all([
      getProjectTeam(project.id), editable ? listTeamCandidates() : Promise.resolve([]),
    ]);
    return { team, candidates };
  }, [project.id, project.owner_id, editable]);

  const owner = data?.team.find((m) => m.part === "owner");
  const deployers = data?.team.filter((m) => m.part === "deployer") ?? [];
  const owners = data?.candidates.filter((c) => c.role === "owner") ?? [];
  const addable = data?.candidates.filter((c) => c.role === "deployer" && !deployers.some((d) => d.user_id === c.id)) ?? [];

  const run = async (work: () => Promise<void>, message: string) => {
    setBusy(true);
    // onDone refreshes the whole screen, this panel included.
    try { await work(); await onDone(message); }
    catch (e) { onError(friendlyError(e)); }
    finally { setBusy(false); }
  };

  return (
    <Panel icon={Users} title="Team">
      <div className="k-stack">
        <div className="k-field">
          {editable ? (
            <>
              <label className="k-label" htmlFor="team-owner">Project owner</label>
              <select id="team-owner" className="k-select" value={project.owner_id ?? ""} disabled={busy || !data}
                onChange={(e) => {
                  const id = e.target.value || null;
                  const who = owners.find((o) => o.id === id);
                  void run(() => setProjectOwner(project.id, id), who ? `${nameOf(who)} now owns this project.` : "This project has no owner now.");
                }}>
                <option value="">No owner</option>
                {owner && !owners.some((o) => o.id === owner.user_id) && <option value={owner.user_id}>{owner.display_name}</option>}
                {owners.map((o) => <option key={o.id} value={o.id}>{nameOf(o)}</option>)}
              </select>
              <p className="k-helper" style={{ margin: 0 }}>The owner adds this project’s staffing needs. Only accounts with the Project owner role are listed.</p>
            </>
          ) : (
            <>
              <span className="k-label">Project owner</span>
              <span>{owner?.display_name ?? "No owner yet"}</span>
            </>
          )}
        </div>

        <div className="k-field">
          <span className="k-label" id="team-deployers">Deployers</span>
          {deployers.length === 0 && <p className="k-helper" style={{ margin: 0 }}>No Deployers yet.</p>}
          {deployers.length > 0 && (
            <ul className="k-activity" aria-labelledby="team-deployers">
              {deployers.map((d) => (
                <li key={d.user_id} className="k-staffing">
                  <span>{d.display_name}</span>
                  {editable && (
                    <button type="button" className="k-btn k-btn-ghost" disabled={busy} aria-label={`Remove ${d.display_name} as a Deployer`}
                      onClick={() => void run(() => removeProjectDeployer(project.id, d.user_id), `${d.display_name} is no longer a Deployer on this project.`)}>
                      <UserMinus size={16} aria-hidden="true" />Remove
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {editable && addable.length > 0 && (
          <form className="k-toolbar-row" style={{ alignItems: "flex-end" }} onSubmit={(e) => {
            e.preventDefault();
            const who = addable.find((c) => c.id === newDeployer);
            if (!who) return;
            void run(async () => { await addProjectDeployer(project.id, who.id); setNewDeployer(""); },
              `${nameOf(who)} can now assign workers to this project.`);
          }}>
            <div className="k-field" style={{ minWidth: 200, flex: 1 }}>
              <label className="k-label" htmlFor="team-add">Add a Deployer</label>
              <select id="team-add" className="k-select" value={newDeployer} onChange={(e) => setNewDeployer(e.target.value)}>
                <option value="">Choose a Deployer</option>
                {addable.map((c) => <option key={c.id} value={c.id}>{nameOf(c)}</option>)}
              </select>
            </div>
            <button type="submit" className="k-btn k-btn-outline" disabled={!newDeployer || busy}>{busy ? "Saving…" : "Add Deployer"}</button>
          </form>
        )}
        {editable && data && addable.length === 0 && deployers.length === 0 && (
          <p className="k-helper" style={{ margin: 0 }}>Give someone the Deployer role in User access to add them here.</p>
        )}
      </div>
    </Panel>
  );
}
