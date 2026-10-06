import { SearchX } from "lucide-react";
import { Link } from "react-router-dom";
import { PageHeader } from "@/components/kova/PageHeader";
import { Panel } from "@/components/kova/Panel";
import { EmptyState } from "@/components/kova/EmptyState";

/** Any address that isn't a screen in the app. */
export function NotFound() {
  return (
    <>
      <PageHeader eyebrow="Workforce system" title="Page not found" back="/" />
      <Panel title="This address" padded={false}>
        <EmptyState
          icon={SearchX}
          title="There’s no page here"
          action={<Link to="/" className="k-btn k-btn-outline">Go to home</Link>}
        >
          The link may be mistyped or out of date.
        </EmptyState>
      </Panel>
    </>
  );
}
