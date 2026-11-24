import {
  BarChart3, Briefcase, ClipboardList, FileText, LayoutDashboard, Settings, Users,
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
export const navGroups = ["Overview", "Workforce", "Projects"] as const;
export type NavGroup = (typeof navGroups)[number];

// Order within a section matters. Workers holds both the directory and Find workers (tabs).
export const navItems: NavItem[] = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, show: () => true, group: "Overview" },
  { to: "/reports", label: "Reports", icon: BarChart3, show: () => true, group: "Overview" },
  { to: "/workers", label: "Workers", icon: Users, show: () => true, group: "Workforce" },
  { to: "/applications", label: "Applications", icon: FileText, show: () => true, group: "Workforce" },
  { to: "/projects", label: "Projects & sites", icon: Briefcase, show: () => true, group: "Projects" },
  { to: "/assignments", label: "Assignments", icon: ClipboardList, show: () => true, group: "Projects" },
];

/** As KOVA: the Admin screens (User access, Skills) sit behind one Settings link at the foot of the menu. */
export const settingsLink = { to: "/settings", label: "Settings", icon: Settings, show: can.manageAccess };

/** The item whose path is the longest match, so /workers/new highlights Workers; "/" only matches itself. */
export function activeItem(items: NavItem[], pathname: string): string | undefined {
  return items
    .filter((i) => (i.to === "/" ? pathname === "/" : pathname === i.to || pathname.startsWith(`${i.to}/`)))
    .sort((a, b) => b.to.length - a.to.length)[0]?.to;
}
