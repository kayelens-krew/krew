import { useScreenData } from "@/hooks/useScreenData";
import { useAuth, useRole } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { must } from "@/lib/errors";

/** The projects the signed-in person owns and the ones they're a Deployer on. */
async function myProjects(userId: string) {
  if (!supabase) throw new Error("Supabase is not configured");
  const [owned, deploys] = await Promise.all([
    supabase.from("projects").select("id").eq("owner_id", userId),
    supabase.from("project_deployers").select("project_id").eq("user_id", userId),
  ]);
  return {
    owns: new Set((must(owned) as { id: string }[]).map((r) => r.id)),
    deploys: new Set((must(deploys) as { project_id: string }[]).map((r) => r.project_id)),
  };
}

/**
 * Project-scoped rights for the UI. Admin can do both on every project; a Project owner
 * can change staffing needs on the projects they own; a Deployer can shortlist and assign
 * on the projects they're given. View as previews the role only, so an Admin previewing
 * an owner or Deployer sees no project of their own. Grants nothing: the database checks.
 */
export function useProjectRights() {
  const role = useRole();
  const { profile, previewRole } = useAuth();
  const previewing = profile?.role === "admin" && Boolean(previewRole);
  const userId = profile?.id ?? "";
  const scoped = !previewing && (role === "owner" || role === "deployer");
  const { data } = useScreenData(
    async () => (scoped && userId ? myProjects(userId) : { owns: new Set<string>(), deploys: new Set<string>() }),
    [scoped, userId],
  );
  const owns = data?.owns ?? new Set<string>();
  const deploys = data?.deploys ?? new Set<string>();
  return {
    /** True for a Project owner or Deployer (not an Admin's View as preview): they have "my projects". */
    scoped,
    /** False until the person's projects have loaded. */
    loaded: !scoped || Boolean(data),
    /** Projects the person owns or deploys to. */
    myIds: new Set([...owns, ...deploys]),
    /** Add or change a project's staffing needs. */
    canRequest: (projectId: string) => role === "admin" || (role === "owner" && owns.has(projectId)),
    /** Shortlist, record contact and run the assignment workflow on a project. */
    canDeploy: (projectId: string | null | undefined) =>
      role === "admin" || (role === "deployer" && Boolean(projectId) && deploys.has(projectId!)),
    /** True for Admin and for a Deployer with at least one project. */
    deploysAny: role === "admin" || (role === "deployer" && deploys.size > 0),
    deployIds: deploys,
  };
}
