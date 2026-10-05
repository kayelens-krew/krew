import { Hammer } from "lucide-react";
import { Link } from "react-router-dom";
import { PageHeader } from "@/components/kova/PageHeader";
import { Panel } from "@/components/kova/Panel";
import { EmptyState } from "@/components/kova/EmptyState";

/** Placeholder for screens built in later phases. */
export function NotBuilt() {
  return (
    <>
      <PageHeader eyebrow="Starter" title="Not built yet" back="/" />
      <Panel title="This screen" padded={false}>
        <EmptyState
          icon={Hammer}
          title="Coming in a later phase"
          action={<Link to="/" className="k-btn k-btn-outline">Go to home</Link>}
        >
          See docs/phases for which day builds this screen.
        </EmptyState>
      </Panel>
    </>
  );
}
