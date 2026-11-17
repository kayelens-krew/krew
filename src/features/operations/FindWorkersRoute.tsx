import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ListPlus, UserPlus } from "lucide-react";
import { Notice } from "@/components/kova/Notice";
import { useRole } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { formatDay } from "@/lib/time";
import { FindWorkersPage, type RowActions } from "@/features/matching/FindWorkersPage";
import { addToShortlist, createAssignment, createShortlist, getProject, getShortlist, type Project } from "./api";
import { ShortlistView } from "./ShortlistView";
import { useProjectRights } from "./rights";

/** Find workers with Admin or Deployer actions: shortlist results; propose when searching for a project.
 * A Deployer acts only when searching for one of their projects. */
export function FindWorkersRoute() {
  const role = useRole();
  const [params, setParams] = useSearchParams();
  const rights = useProjectRights();
  const projectId = params.get("project");
  const shortlistId = params.get("shortlist");
  const canAct = projectId ? rights.canDeploy(projectId) : role === "admin";
  const [project, setProject] = useState<Project | null>(null);
  const [onList, setOnList] = useState<Set<string>>(new Set());
  const [proposed, setProposed] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!canAct || !projectId) { setProject(null); return; }
    getProject(projectId).then((d) => setProject(d.project)).catch(() => setProject(null));
  }, [canAct, projectId]);

  useEffect(() => {
    if (!canAct || !shortlistId) { setOnList(new Set()); return; }
    getShortlist(shortlistId).then((d) => setOnList(new Set(d.items.map((i) => i.worker_id)))).catch(() => undefined);
  }, [canAct, shortlistId]);

  if (!canAct) return <FindWorkersPage />;

  const rowActions: RowActions = (hit, q) => (
    <div className="k-toolbar-row">
      <button type="button" className="k-btn k-btn-outline" disabled={busy === `s-${hit.id}` || onList.has(hit.id)}
        onClick={async () => {
          setBusy(`s-${hit.id}`);
          try {
            let listId = shortlistId;
            if (!listId) {
              const where = [q.city, q.province].filter(Boolean).join(", ");
              const list = await createShortlist({
                name: `${project ? `${project.name} · ` : ""}${where || "Any location"} · from ${formatDay(q.start)}`,
                project_id: project?.id ?? null, skill_ids: q.skills, site_province: q.province || null, site_city: q.city || null,
                start_date: q.start, headcount: q.headcount,
              });
              listId = list.id;
              const n = new URLSearchParams(params);
              n.set("shortlist", listId);
              setParams(n, { replace: true });
            }
            await addToShortlist(listId, hit.id);
            setOnList((s) => new Set(s).add(hit.id));
            setNotice({ tone: "success", text: `${hit.full_name} added to the shortlist. This doesn’t reserve them.` });
          } catch (e) {
            setNotice({ tone: "error", text: friendlyError(e) });
          } finally {
            setBusy(null);
          }
        }}>
        <ListPlus size={16} aria-hidden="true" />{onList.has(hit.id) ? "Shortlisted" : "Shortlist"}
      </button>
      {project && (
        <button type="button" className="k-btn k-btn-primary" disabled={busy === `p-${hit.id}` || proposed.has(hit.id)}
          onClick={async () => {
            setBusy(`p-${hit.id}`);
            try {
              await createAssignment(hit.id, project.id, q.skills[0], q.start);
              setProposed((s) => new Set(s).add(hit.id));
              setNotice({ tone: "success", text: `${hit.full_name} proposed for ${project.name}. They’re reserved until the assignment ends or is cancelled.` });
            } catch (e) {
              setNotice({ tone: "error", text: `${hit.full_name}: ${friendlyError(e)}` });
            } finally {
              setBusy(null);
            }
          }}>
          <UserPlus size={16} aria-hidden="true" />{proposed.has(hit.id) ? "Proposed" : "Propose"}
        </button>
      )}
    </div>
  );

  return (
    <>
      {(project || notice || shortlistId) && (
        <div className="k-stack" style={{ marginBottom: 16 }}>
          {project && <Notice tone="info">Finding workers for <Link to={`/projects/${project.id}`}>{project.name}</Link>. Propose reserves the worker for this project.</Notice>}
          {notice && <Notice tone={notice.tone} onDismiss={notice.tone === "success" ? () => setNotice(null) : undefined}>{notice.text}</Notice>}
          {shortlistId && params.get("step") !== "shortlist" && (
            <div><button type="button" className="k-btn k-btn-outline" onClick={() => { const n = new URLSearchParams(params); n.set("step", "shortlist"); setParams(n); }}>
              Go to shortlist ({onList.size})
            </button></div>
          )}
        </div>
      )}
      <FindWorkersPage rowActions={rowActions} shortlistStep={shortlistId ? (
        <div className="k-stack">
          <div><button type="button" className="k-btn k-btn-outline" onClick={() => { const n = new URLSearchParams(params); n.set("step", "results"); setParams(n); }}>Back to results</button></div>
          <ShortlistView id={shortlistId} />
        </div>
      ) : <Notice tone="info">Add workers from the results to start a shortlist.</Notice>} />
    </>
  );
}
