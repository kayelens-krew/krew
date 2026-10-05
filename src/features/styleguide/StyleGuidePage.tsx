import { useState } from "react";
import { Archive, Palette, Plus, SearchX, Users } from "lucide-react";
import { PageHeader } from "@/components/kova/PageHeader";
import { Panel } from "@/components/kova/Panel";
import { Notice } from "@/components/kova/Notice";
import { StatusPill } from "@/components/kova/StatusPill";
import { EmptyState } from "@/components/kova/EmptyState";
import { PillTabs } from "@/components/kova/Tabs";
import { Checklist, StepIndicator, StickyActionBar } from "@/components/kova/Steps";

// FICTIONAL sample rows for layout only. Not company data.
const sample = [
  { id: "demo-1", name: "Sample Worker A", sub: "Fictional record", skill: "Welding", place: "Tarlac City, Tarlac", status: "Available", confirmed: "Confirmed yesterday" },
  { id: "demo-2", name: "Sample Worker B", sub: "Fictional record", skill: "Masonry", place: "Capas, Tarlac", status: "Needs confirmation", confirmed: "Last confirmed 12 days ago" },
  { id: "demo-3", name: "Sample Worker C", sub: "Fictional record", skill: "Carpentry", place: "Angeles, Pampanga", status: "Deployed", confirmed: "Confirmed 2 days ago" },
];

export function StyleGuidePage() {
  const [tab, setTab] = useState<"all" | "new" | "review">("all");
  const [showSuccess, setShowSuccess] = useState(false);
  const [showBar, setShowBar] = useState(false);
  const [name, setName] = useState("");
  const [skill, setSkill] = useState("");
  const [day, setDay] = useState(1);

  const stillNeeded = [!name && "name", !skill && "a skill"].filter(Boolean) as string[];

  return (
    <div className={showBar ? "k-has-sticky-bar" : undefined}>
      <PageHeader
        eyebrow="Starter"
        title="Style guide"
        description="Every KOVA pattern in one place. Sample content is fictional."
        back="/"
        actions={<>
          <button type="button" className="k-btn k-btn-outline" onClick={() => setShowBar((v) => !v)}>
            {showBar ? "Hide action bar" : "Show action bar"}
          </button>
          <button type="button" className="k-btn k-btn-primary"><Plus size={18} aria-hidden="true" />Add worker</button>
        </>}
      />

      <Panel icon={Palette} title="Buttons and pills">
        <div className="k-actions-row" style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 20 }}>
          <button type="button" className="k-btn k-btn-primary">Save worker</button>
          <button type="button" className="k-btn k-btn-primary" disabled>Saving…</button>
          <button type="button" className="k-btn k-btn-outline">Export CSV</button>
          <button type="button" className="k-btn k-btn-ghost">← Back</button>
          <button type="button" className="k-btn k-btn-danger-outline"><Archive size={16} aria-hidden="true" />Archive worker</button>
          <button type="button" className="k-btn k-btn-danger">Archive</button>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 20 }}>
          {["New", "Needs confirmation", "Approved", "Deployed", "Unavailable", "Rejected", "Cancelled"].map((s) => (
            <StatusPill key={s} status={s} />
          ))}
          <span className="k-badge">Welding</span>
          <span className="k-badge">Masonry</span>
        </div>
        <PillTabs
          label="Application status"
          value={tab}
          onChange={setTab}
          tabs={[{ id: "all", label: "All" }, { id: "new", label: "New" }, { id: "review", label: "Under review" }]}
        />
      </Panel>

      <Panel title="Notices">
        <div style={{ display: "grid", gap: 12 }}>
          <Notice tone="info" action={<button type="button" className="k-btn k-btn-outline">Return</button>}>
            Viewing as Contributor — actions are attributed to you.
          </Notice>
          <Notice tone="warning">Availability for 3 workers hasn’t been confirmed in 7 days.</Notice>
          <Notice tone="error">This worker was assigned by someone else. Choose another worker.</Notice>
          {showSuccess
            ? <Notice tone="success" onDismiss={() => setShowSuccess(false)}>Worker saved. This message closes after 8 seconds.</Notice>
            : <div><button type="button" className="k-btn k-btn-outline" onClick={() => setShowSuccess(true)}>Show success notice</button></div>}
        </div>
      </Panel>

      <Panel
        icon={Users}
        title="Workers"
        count={sample.length}
        padded={false}
        footer="Fictional sample · resize below 700px to see stacked cards"
      >
        <div className="k-table-wrap">
          <table className="k-table">
            <thead>
              <tr><th scope="col">Name</th><th scope="col">Skill</th><th scope="col">Location</th><th scope="col">Availability</th></tr>
            </thead>
            <tbody>
              {sample.map((w) => (
                <tr key={w.id}>
                  <td data-label="Name">
                    <span>
                      <a className="k-row-link" href={`?open=${w.id}`}>{w.name}</a>
                      <span className="k-cell-sub">{w.sub}</span>
                    </span>
                  </td>
                  <td data-label="Skill"><span className="k-badge">{w.skill}</span></td>
                  <td data-label="Location">{w.place}</td>
                  <td data-label="Availability">
                    <span><StatusPill status={w.status} /><span className="k-cell-sub">{w.confirmed}</span></span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Multi-step form">
        <StepIndicator steps={["Details", "Skills", "Review"]} current={0} />
        <div className="k-form-card k-form-width">
          <div className="k-grid">
            <div className="k-field">
              <label className="k-label" htmlFor="sg-name">Full name</label>
              <input id="sg-name" className="k-input" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="k-field">
              <label className="k-label" htmlFor="sg-skill">Primary skill</label>
              <select id="sg-skill" className="k-select" value={skill} onChange={(e) => setSkill(e.target.value)}>
                <option value="">Choose a skill</option>
                <option>Welding</option><option>Masonry</option><option>Carpentry</option>
              </select>
            </div>
            <div className="k-field">
              <label className="k-label" htmlFor="sg-src">Source</label>
              <input id="sg-src" className="k-input" value="Manual entry" readOnly />
            </div>
          </div>
          <div style={{ marginTop: 24 }}>
            <Checklist items={[{ label: "Name entered", done: !!name }, { label: "At least one skill", done: !!skill }]} />
          </div>
        </div>
        <p className="k-step-label" style={{ margin: "24px 0 10px" }}>Start date</p>
        <div className="k-date-tiles">
          {["Mon 5", "Tue 6", "Wed 7", "Thu 8", "Fri 9", "Sat 10"].map((d, i) => (
            <button key={d} type="button" className="k-date-tile" aria-pressed={day === i} disabled={i === 5} onClick={() => setDay(i)}>
              <span style={{ display: "block", fontSize: 12 }}>{d.split(" ")[0]}</span>
              <strong style={{ fontSize: 18 }}>{d.split(" ")[1]}</strong>
              {i === 5 && <span className="sr-only"> unavailable</span>}
            </button>
          ))}
        </div>
      </Panel>

      <Panel title="Empty state" padded={false}>
        <EmptyState icon={SearchX} title="No matches" action={<button type="button" className="k-btn k-btn-outline">Adjust filters</button>}>
          Try another skill or widen the location.
        </EmptyState>
      </Panel>

      {showBar && (
        <StickyActionBar
          summary={<><span>Step 1 of 3</span><span>{name || "Unnamed worker"}{skill && ` · ${skill}`}</span></>}
          stillNeeded={stillNeeded}
          label="Continue"
          onContinue={() => setShowBar(false)}
        />
      )}
    </div>
  );
}
