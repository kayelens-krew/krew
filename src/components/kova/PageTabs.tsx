import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import type { LucideIcon } from "lucide-react";

/**
 * Tabs that are pages of their own (Settings, Workers): each tab is a link with its own
 * address, so its code loads only when opened. The open tab's main button sits on the right.
 * An optional icon per tab helps people who skim.
 */
export function PageTabs({ label, tabs, action }: {
  label: string; tabs: readonly { to: string; label: string; icon?: LucideIcon }[]; action?: ReactNode;
}) {
  const { pathname } = useLocation();
  return (
    <div className="k-settings-tabbar">
      <nav className="k-tabs" aria-label={label}>
        {tabs.map(({ to, label: text, icon: Icon }) => (
          <Link key={to} to={to} className="k-tab" aria-current={pathname === to ? "page" : undefined}>
            {Icon && <Icon size={16} aria-hidden="true" />}{text}
          </Link>
        ))}
      </nav>
      {action}
    </div>
  );
}
