import type { ReactNode } from "react";
import { ChevronLeft, SearchX, TriangleAlert } from "lucide-react";
import { EmptyState } from "@/components/kova/EmptyState";

/** One view in the rail: its count, and a warning when it needs the Admin. */
export interface RailItem { id: string; section: string; label: string; count: number; warn?: boolean; note?: string }

/**
 * KOVA's Settings layout: a rail of views grouped under headings on the left, the open
 * view on the right. On a phone the rail is the first screen and a view opens on its own,
 * with "All lists" to go back (`open`).
 */
export function ListLayout({ label, items, selected, onSelect, search, onSearch, open, children }: {
  /** Names the rail and the pane, e.g. "User access". */
  label: string;
  items: RailItem[];
  selected: string;
  onSelect: (id: string) => void;
  /** The rail's search, across every list of the tab. */
  search: string;
  onSearch: (value: string) => void;
  /** A view (or the search results) is showing; on a phone the rail hides. */
  open: boolean;
  children: ReactNode;
}) {
  const sections = [...new Set(items.map((item) => item.section))];
  return (
    <div className={`k-settings-lists${open ? " open" : ""}`}>
      <nav className="k-settings-rail" aria-label={`${label} lists`}>
        <input className="k-input" type="search" value={search} placeholder="Search every list" aria-label="Search every list"
          onChange={(e) => onSearch(e.target.value)} />
        {sections.map((section) => (
          <div key={section} className="k-settings-rail-section">
            <h2>{section}</h2>
            {items.filter((item) => item.section === section).map((item) => (
              <button type="button" key={item.id} className="k-settings-rail-item"
                aria-current={item.id === selected && !search.trim() ? "true" : undefined} onClick={() => onSelect(item.id)}>
                <span>{item.label}{item.note && <small>{item.note}</small>}</span>
                <span className={`k-settings-count${item.warn ? " warn" : ""}`} aria-label={`${item.count}${item.warn ? ", needs attention" : ""}`}>
                  {item.warn && <TriangleAlert size={12} aria-hidden="true" />}{item.count}
                </span>
              </button>
            ))}
          </div>
        ))}
      </nav>
      <section className="k-settings-pane" aria-label={label}>{children}</section>
    </div>
  );
}

/** A view's heading: back (phones), title, what it's for, and its main button. */
export function PaneHead({ title, about, onBack, action }: { title: string; about: string; onBack: () => void; action?: ReactNode }) {
  return (
    <div className="k-settings-pane-head">
      <div>
        <button type="button" className="k-settings-back" onClick={onBack}><ChevronLeft size={16} aria-hidden="true" />All lists</button>
        <h3>{title}</h3>
        <p>{about}</p>
      </div>
      {action}
    </div>
  );
}

/** A view's own search and, optionally, its status filter. */
export function PaneTools<S extends string>({ search, onSearch, searchLabel, status, onStatus, statuses }: {
  search: string; onSearch: (value: string) => void; searchLabel: string;
  status?: S; onStatus?: (value: S) => void; statuses?: readonly { value: S; label: string }[];
}) {
  return (
    <div className="k-settings-tools">
      <input className="k-input" type="search" value={search} placeholder={searchLabel} aria-label={searchLabel}
        onChange={(e) => onSearch(e.target.value)} />
      {status && onStatus && statuses && (
        <select className="k-select" aria-label="Status filter" value={status} onChange={(e) => onStatus(e.target.value as S)}>
          {statuses.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      )}
    </div>
  );
}

/** The yellow banner above a tab's lists: what still needs the Admin. */
export function SetupBanner({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="k-notice k-notice-warning k-settings-setup" role="status">
      <TriangleAlert size={18} aria-hidden="true" />
      <div><b>{title}</b> {children}</div>
    </div>
  );
}

/** Search results across a tab's lists; each opens its list, searched for it. */
export function SearchResults({ term, hits, onBack }: {
  term: string; hits: { key: string; title: string; detail: string; open: () => void }[]; onBack: () => void;
}) {
  return (
    <>
      <PaneHead title={`Results for “${term}”`} about={`${hits.length} match${hits.length === 1 ? "" : "es"}.`} onBack={onBack} />
      {hits.length ? (
        <div className="k-settings-hits">
          {hits.map((hit) => (
            <button type="button" key={hit.key} onClick={hit.open}>
              <span>{hit.title}</span>
              <small>{hit.detail}</small>
            </button>
          ))}
        </div>
      ) : <EmptyState icon={SearchX} title="Nothing matches">Check the spelling.</EmptyState>}
    </>
  );
}
