import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  BarChart3, Briefcase, CalendarCheck, ClipboardList, FileText, Search, ShieldCheck, Users, type LucideIcon,
} from "lucide-react";
import { PageHeader } from "@/components/kova/PageHeader";
import { Notice } from "@/components/kova/Notice";
import { PillTabs } from "@/components/kova/Tabs";
import { useRefresh } from "@/hooks/useRefresh";
import { can, roleLabel, type Role } from "@/lib/roles";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

interface HomeCard {
  to: string;
  icon: LucideIcon;
  title: string;
  show: (r: Role) => boolean;
}

// Order matters: Find workers leads (docs/design.md → Home).
const cards: HomeCard[] = [
  { to: "/find", icon: Search, title: "Find workers", show: () => true },
  { to: "/workers", icon: Users, title: "Workers", show: () => true },
  { to: "/availability", icon: CalendarCheck, title: "Update availability", show: can.editWorkers },
  { to: "/applications", icon: FileText, title: "Applications", show: () => true },
  { to: "/projects", icon: Briefcase, title: "Projects & sites", show: () => true },
  { to: "/assignments", icon: ClipboardList, title: "Assignments", show: () => true },
  { to: "/reports", icon: BarChart3, title: "Reports", show: () => true },
  { to: "/access", icon: ShieldCheck, title: "User access", show: can.manageAccess },
];

export function HomePage() {
  // Starter-only preview switch. Real role comes from the active profile (Day 1)
  // and is enforced by RLS; this never grants access.
  const [previewRole, setPreviewRole] = useState<Role>("admin");
  const { register } = useRefresh();

  const load = useCallback(async () => {
    if (!supabase) return;
    const { error } = await supabase.auth.getSession();
    if (error) throw error;
  }, []);
  useEffect(() => register(load), [register, load]);

  return (
    <div className="home-shell">
      <PageHeader
        eyebrow={roleLabel[previewRole]}
        title="Find your next worker"
        description="Find workers by skill, location and availability."
        actions={<Link to="/find" className="k-btn k-btn-primary"><Search size={18} aria-hidden="true" />Find workers</Link>}
      />

      <div style={{ display: "grid", gap: 16, marginBottom: 28 }}>
        {!isSupabaseConfigured && (
          <Notice tone="warning">
            Supabase isn’t connected. Copy <code>.env.example</code> to <code>.env.local</code> and add your project URL and publishable key.
          </Notice>
        )}
        <Notice
          tone="info"
          action={<PillTabs<Role>
            label="Preview role"
            value={previewRole}
            onChange={setPreviewRole}
            tabs={[{ id: "admin", label: "Admin" }, { id: "contributor", label: "Contributor" }, { id: "viewer", label: "Viewer" }]}
          />}
        >
          Design preview. Switch roles to see which cards each role gets. This doesn’t change access.
        </Notice>
      </div>

      <nav aria-label="Main sections" className="k-card-grid">
        {cards.filter((c) => c.show(previewRole)).map(({ to, icon: Icon, title }) => (
          <Link key={to} to={to} className="k-home-card">
            <Icon size={24} aria-hidden="true" />
            <span>
              <span className="k-home-card-title">{title}</span>
              {/* Count line ("3 open · 1 needs confirmation") comes from real data in later phases. */}
            </span>
          </Link>
        ))}
      </nav>

      <p className="k-helper" style={{ marginTop: 28 }}>
        Building a screen? See every pattern on the <Link to="/style-guide">style guide</Link>.
      </p>
    </div>
  );
}
