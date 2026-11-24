import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { CalendarCheck, Download, FileUp, List, MessageSquareText, Plus, Search } from "lucide-react";
import { PageHeader } from "@/components/kova/PageHeader";
import { PageTabs } from "@/components/kova/PageTabs";
import { MoreMenu } from "@/components/kova/MoreMenu";
import { useExtras, useRole } from "@/lib/auth";
import { can } from "@/lib/roles";

/**
 * One Workers heading for its tabs (one sidebar entry): the list, the job search
 * that ranks who fits, and, for those who edit workers, the availability check list.
 * Adding a worker is the one main button; the other ways in sit under More.
 */
export function WorkersHeader({ tabAction }: { tabAction?: ReactNode }) {
  const role = useRole();
  const extras = useExtras();
  const edits = can.editWorkers(role, extras);
  const tabs = [
    { to: "/workers", label: "Worker list", icon: List },
    { to: "/workers/find", label: "Find workers", icon: Search },
    ...(edits ? [{ to: "/workers/availability", label: "Update availability", icon: CalendarCheck }] : []),
  ];
  return (
    <>
      <PageHeader
        eyebrow="Workforce"
        title="Workers"
        description="Browse and update your workers, or find the right ones for a job."
        back="/"
        actions={edits && (<>
          <MoreMenu items={[
            { to: "/workers/parse", label: "Add from a chat message", icon: MessageSquareText, hint: "Paste a text or Messenger message" },
            { to: "/workers/import", label: "Add many from a file", icon: FileUp, hint: "From an Excel or Google Sheets list" },
            ...(can.export(role) ? [{ to: "/reports", label: "Download as a spreadsheet", icon: Download, hint: "Opens in Excel" }] : []),
          ]} />
          <Link to="/workers/new" className="k-btn k-btn-primary"><Plus size={18} aria-hidden="true" />Add worker</Link>
        </>)}
      />
      <PageTabs label="Workers" tabs={tabs} action={tabAction} />
    </>
  );
}
