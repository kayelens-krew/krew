import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { FileUp, MessageSquareText, Plus } from "lucide-react";
import { PageHeader } from "@/components/kova/PageHeader";
import { PageTabs } from "@/components/kova/PageTabs";
import { useExtras, useRole } from "@/lib/auth";
import { can } from "@/lib/roles";

/**
 * One Workers heading for its tabs (one sidebar entry): the directory, the job search
 * that ranks who fits, and, for those who edit workers, the availability check list.
 * The record-keeping buttons show for those who edit workers.
 */
export function WorkersHeader({ tabAction }: { tabAction?: ReactNode }) {
  const role = useRole();
  const extras = useExtras();
  const edits = can.editWorkers(role, extras);
  const tabs = [
    { to: "/workers", label: "All workers" },
    { to: "/workers/find", label: "Find workers" },
    ...(edits ? [{ to: "/workers/availability", label: "Update availability" }] : []),
  ];
  return (
    <>
      <PageHeader
        eyebrow="Workforce"
        title="Workers"
        description="Browse and update your workers, or find the right ones for a job."
        back="/"
        actions={edits && (<>
          {can.export(role) && <Link to="/reports" className="k-btn k-btn-outline">Export CSV</Link>}
          <Link to="/workers/import" className="k-btn k-btn-outline"><FileUp size={18} aria-hidden="true" />Import</Link>
          <Link to="/workers/parse" className="k-btn k-btn-outline"><MessageSquareText size={18} aria-hidden="true" />Parse a message</Link>
          <Link to="/workers/new" className="k-btn k-btn-primary"><Plus size={18} aria-hidden="true" />Add worker</Link>
        </>)}
      />
      <PageTabs label="Workers" tabs={tabs} action={tabAction} />
    </>
  );
}
