import {
  BarChart3, Briefcase, CalendarCheck, ClipboardList, FileText, LayoutDashboard, Search, ShieldCheck, Tags, Users,
  type LucideIcon,
} from "lucide-react";
import { can, type Extras, type Role } from "@/lib/roles";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  show: (r: Role, x: Extras) => boolean;
  group: NavGroup;
}

/** Sidebar sections, in order. A section with no screens for the role isn't shown. */
export const navGroups = ["Overview", "Workforce", "Projects", "Admin"] as const;
export type NavGroup = (typeof navGroups)[number];

// Order within a section matters: Find workers leads Workforce (docs/design.md → Home).
export const navItems: NavItem[] = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, show: () => true, group: "Overview" },
  { to: "/reports", label: "Reports", icon: BarChart3, show: () => true, group: "Overview" },
  { to: "/find", label: "Find workers", icon: Search, show: () => true, group: "Workforce" },
  { to: "/workers", label: "Workers", icon: Users, show: () => true, group: "Workforce" },
  { to: "/availability", label: "Update availability", icon: CalendarCheck, show: can.editWorkers, group: "Workforce" },
  { to: "/applications", label: "Applications", icon: FileText, show: () => true, group: "Workforce" },
  { to: "/projects", label: "Projects & sites", icon: Briefcase, show: () => true, group: "Projects" },
  { to: "/assignments", label: "Assignments", icon: ClipboardList, show: () => true, group: "Projects" },
  { to: "/access", label: "User access", icon: ShieldCheck, show: can.manageAccess, group: "Admin" },
  { to: "/skills", label: "Skills", icon: Tags, show: can.manageSkills, group: "Admin" },
];

/** The item whose path is the longest match, so /workers/new highlights Workers; "/" only matches itself. */
export function activeItem(items: NavItem[], pathname: string): string | undefined {
  return items
    .filter((i) => (i.to === "/" ? pathname === "/" : pathname === i.to || pathname.startsWith(`${i.to}/`)))
    .sort((a, b) => b.to.length - a.to.length)[0]?.to;
}
