export type Role = "admin" | "contributor" | "viewer" | "owner" | "deployer";

/** Every role, in the order screens list them. */
export const roles: Role[] = ["admin", "contributor", "owner", "deployer", "viewer"];

export const roleLabel: Record<Role, string> = {
  admin: "Admin",
  contributor: "Contributor",
  viewer: "Viewer",
  owner: "Project owner",
  deployer: "Deployer",
};

/** What a person's account allows beyond its role. */
export interface Extras {
  /** "Can also edit workers" (owner and Deployer only; Admin-set). */
  contribute?: boolean;
}

/** Roles that can be given "Can also edit workers". */
export const canTakeContribute = (r: Role) => r === "owner" || r === "deployer";

/**
 * UI-only capability map mirroring docs/prd.md. It hides actions a role cannot use;
 * it grants nothing. The database must enforce the same rules. Project-scoped rights
 * (an owner's or Deployer's own projects) are checked with useProjectRights.
 */
export const can = {
  editWorkers: (r: Role, x: Extras = {}) =>
    r === "admin" || r === "contributor" || (canTakeContribute(r) && Boolean(x.contribute)),
  manageApplications: (r: Role) => r === "admin",
  manageProjects: (r: Role) => r === "admin",
  manageAssignments: (r: Role) => r === "admin",
  manageAccess: (r: Role) => r === "admin",
  manageSkills: (r: Role) => r === "admin",
  export: (r: Role) => r === "admin",
};
