import {
  BarChart3, Briefcase, CalendarCheck, ClipboardList, FileText, LayoutDashboard, Search, ShieldCheck, Tags, Users,
  type LucideIcon,
} from "lucide-react";
import { can, type Role } from "@/lib/roles";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  show: (r: Role) => boolean;
}

// Order matters: Find workers leads (docs/design.md → Home). Home's Quick actions use the same list.
export const navItems: NavItem[] = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, show: () => true },
  { to: "/find", label: "Find workers", icon: Search, show: () => true },
  { to: "/workers", label: "Workers", icon: Users, show: () => true },
  { to: "/availability", label: "Update availability", icon: CalendarCheck, show: can.editWorkers },
  { to: "/applications", label: "Applications", icon: FileText, show: () => true },
  { to: "/projects", label: "Projects & sites", icon: Briefcase, show: () => true },
  { to: "/assignments", label: "Assignments", icon: ClipboardList, show: () => true },
  { to: "/reports", label: "Reports", icon: BarChart3, show: () => true },
  { to: "/access", label: "User access", icon: ShieldCheck, show: can.manageAccess },
  { to: "/skills", label: "Skills", icon: Tags, show: can.manageSkills },
];

/** The item whose path is the longest match, so /workers/new highlights Workers; "/" only matches itself. */
export function activeItem(items: NavItem[], pathname: string): string | undefined {
  return items
    .filter((i) => (i.to === "/" ? pathname === "/" : pathname === i.to || pathname.startsWith(`${i.to}/`)))
    .sort((a, b) => b.to.length - a.to.length)[0]?.to;
}
