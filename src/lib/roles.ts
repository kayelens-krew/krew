export type Role = "admin" | "contributor" | "viewer";

export const roleLabel: Record<Role, string> = {
  admin: "Admin",
  contributor: "Contributor",
  viewer: "Viewer",
};

/**
 * UI-only capability map mirroring docs/prd.md. It hides actions a role cannot use;
 * it grants nothing. The database must enforce the same rules.
 */
export const can = {
  editWorkers: (r: Role) => r === "admin" || r === "contributor",
  manageApplications: (r: Role) => r === "admin",
  manageProjects: (r: Role) => r === "admin",
  manageAssignments: (r: Role) => r === "admin",
  manageAccess: (r: Role) => r === "admin",
  manageSkills: (r: Role) => r === "admin",
  export: (r: Role) => r === "admin",
};
