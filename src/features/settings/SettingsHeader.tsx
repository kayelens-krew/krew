import type { ReactNode } from "react";
import { PageHeader } from "@/components/kova/PageHeader";
import { PageTabs } from "@/components/kova/PageTabs";

/** Settings tabs, in order. */
export const settingsTabs = [
  { to: "/settings/access", label: "User access" },
  { to: "/settings/skills", label: "Skills" },
] as const;

/**
 * KOVA-style Settings heading: one page title, then a tab bar with the open tab's
 * main button on the right (e.g. Invite people on User access).
 */
export function SettingsHeader({ action }: { action?: ReactNode }) {
  return (
    <>
      <PageHeader eyebrow="Administration" title="Settings" back="/"
        description="Manage who can use KREW and the skills workers can have." />
      <PageTabs label="Settings" tabs={settingsTabs} action={action} />
    </>
  );
}
