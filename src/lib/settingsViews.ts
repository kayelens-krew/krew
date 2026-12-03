import { INVITE_DAYS } from "@/lib/invites";
import { can, canTakeContribute, type Role } from "@/lib/roles";

/**
 * Settings' rail views (KOVA's Settings layout): each tab lists its records one view at
 * a time, picked from a rail of views grouped under headings.
 */
export interface SettingsView<T> {
  id: string;
  section: string;
  label: string;
  /** What the view is for, under its title. */
  about: string;
  test: (item: T) => boolean;
  /** Its items need the Admin, so a count above zero shows as a warning. */
  warn?: boolean;
  /** The heading when the view is empty. */
  empty: string;
}

/** Whether `term` (already trimmed and lowercased) is in any of the fields. */
export const matchesSearch = (term: string, ...fields: (string | null | undefined)[]) =>
  !term || fields.some((field) => (field ?? "").toLowerCase().includes(term));

type AccountFacts = { role: Role; active: boolean; can_contribute: boolean };

const roleView = (role: Role, label: string, about: string): SettingsView<AccountFacts> => ({
  id: role, section: "People", label, about, test: (a) => a.role === role, empty: `No ${label.toLowerCase()} yet`,
});

/** Settings → User access. Pending invites is its own list (INVITES_VIEW). */
export const ACCOUNT_VIEWS: SettingsView<AccountFacts>[] = [
  { id: "all", section: "People", label: "All accounts", about: "Everyone who can sign in to KREW.", test: () => true, empty: "No accounts yet" },
  roleView("admin", "Admins", "Everything, including accounts and Settings."),
  roleView("contributor", "Contributors", "Add and update workers."),
  roleView("owner", "Project owners", "Request workers for their own projects."),
  roleView("deployer", "Deployers", "Assign workers to their own projects."),
  roleView("viewer", "Viewers", "Can look, not change."),
  {
    id: "edit-workers", section: "Access", label: "Can edit workers",
    about: "Who can add and update workers. Admins and Contributors always can; a Project owner or Deployer can when “Can also edit workers” is on in Edit.",
    test: (a) => can.editWorkers(a.role, { contribute: a.can_contribute }), empty: "Nobody can edit workers yet",
  },
  {
    id: "no-access", section: "Access", label: "No access",
    about: "Waiting for an Admin to let them in, or suspended. They can sign in but can’t see or change records.",
    test: (a) => !a.active, empty: "Everyone has access",
  },
];

export const INVITES_VIEW = {
  id: "invites",
  section: "Invites",
  label: "Pending invites",
  about: `People who were emailed an invite and haven’t set up their account yet. A link works once, for ${INVITE_DAYS} days.`,
} as const;

/** Access tags in the accounts table: what the account has beyond its role. */
export const accessTags = (a: AccountFacts) =>
  canTakeContribute(a.role) && a.can_contribute ? ["Can also edit workers"] : [];

type SkillFacts = { active: boolean; aliases: string[] };

/** Settings → Skills. */
export const SKILL_VIEWS: SettingsView<SkillFacts>[] = [
  { id: "all", section: "Skills", label: "All skills", about: "The skills workers can have, and the words the message parser recognizes for each.", test: () => true, empty: "No skills yet" },
  {
    id: "no-words", section: "Needs attention", label: "No parser words",
    about: "The parser only picks these up by their exact name. Open one and add the words people use for it (English or Filipino).",
    test: (s) => s.active && s.aliases.length === 0, warn: true, empty: "Every skill has its words",
  },
  {
    id: "off", section: "Needs attention", label: "Turned off",
    about: "Hidden from skill pickers, searches and the parser. Workers who have one keep it on their profile.",
    test: (s) => !s.active, empty: "No skills are turned off",
  },
];
