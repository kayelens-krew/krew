import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";

/**
 * Tabs that are pages of their own (Settings, Workers): each tab is a link with its own
 * address, so its code loads only when opened. The open tab's main button sits on the right.
 */
export function PageTabs({ label, tabs, action }: { label: string; tabs: readonly { to: string; label: string }[]; action?: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <div className="k-settings-tabbar">
      <nav className="k-tabs" aria-label={label}>
        {tabs.map((t) => (
          <Link key={t.to} to={t.to} className="k-tab" aria-current={pathname === t.to ? "page" : undefined}>
            {t.label}
          </Link>
        ))}
      </nav>
      {action}
    </div>
  );
}
