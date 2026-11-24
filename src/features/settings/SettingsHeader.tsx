import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { PageHeader } from "@/components/kova/PageHeader";

/** Settings tabs, in order. Each is its own address, so a tab's code loads only when opened. */
export const settingsTabs = [
  { to: "/settings/access", label: "User access" },
  { to: "/settings/skills", label: "Skills" },
] as const;

/**
 * KOVA-style Settings heading: one page title, then a tab bar with the open tab's
 * main button on the right (e.g. Invite people on User access).
 */
export function SettingsHeader({ action }: { action?: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <>
      <PageHeader eyebrow="Administration" title="Settings" back="/"
        description="Manage who can use KREW and the skills workers can have." />
      <div className="k-settings-tabbar">
        <nav className="k-tabs" aria-label="Settings">
          {settingsTabs.map((t) => (
            <Link key={t.to} to={t.to} className="k-tab" aria-current={pathname === t.to ? "page" : undefined}>
              {t.label}
            </Link>
          ))}
        </nav>
        {action}
      </div>
    </>
  );
}
