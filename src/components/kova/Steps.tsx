import { Fragment, useId, type ReactNode } from "react";

/** "1 Job — 2 Results — 3 Shortlist". Current step bold blue, others gray. */
export function StepIndicator({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="k-steps" aria-label="Progress">
      {steps.map((label, i) => (
        <Fragment key={label}>
          {i > 0 && <li className="k-step-line" aria-hidden="true" />}
          <li className="k-step" aria-current={i === current ? "step" : undefined}>
            <span className="k-step-num">{i + 1}</span> {label}
          </li>
        </Fragment>
      ))}
    </ol>
  );
}

interface BarProps {
  summary: ReactNode;
  /** Items still missing. Button is disabled while this has entries. */
  stillNeeded: string[];
  label: string;
  busyLabel?: string;
  busy?: boolean;
  onContinue: () => void;
}

/**
 * Sticky frosted action bar. Wrap the page content in `.k-has-sticky-bar`
 * so the bar never covers fields or notices.
 */
export function StickyActionBar({ summary, stillNeeded, label, busyLabel, busy, onContinue }: BarProps) {
  const blocked = stillNeeded.length > 0 || busy;
  return (
    <div className="k-sticky-bar">
      <div className="k-sticky-inner">
        <div className="k-sticky-summary">{summary}</div>
        {stillNeeded.length > 0 && (
          <p className="k-still-needed" aria-live="polite" style={{ margin: 0 }}>
            Still needed: {stillNeeded.join(", ")}
          </p>
        )}
        <button type="button" className="k-btn k-btn-primary k-btn-block" disabled={blocked} onClick={onContinue}>
          {busy ? busyLabel ?? "Saving…" : label}
        </button>
      </div>
    </div>
  );
}

export function Checklist({ items }: { items: { label: string; done: boolean }[] }) {
  const complete = items.every((i) => i.done);
  return (
    <div className="k-checklist" data-complete={complete}>
      <h3>{complete ? "Ready to submit" : "Before you submit"}</h3>
      <ul>
        {items.map((i) => (
          <li key={i.label} data-done={i.done}>
            <span aria-hidden="true">{i.done ? "✓" : "○"}</span> {i.label}
            <span className="sr-only">{i.done ? " (done)" : " (not done)"}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * One numbered part of a long form ("1 Personal details"), so people fill it in
 * from top to bottom. A thin line separates it from the part before.
 */
export function FormSection({ n, title, hint, children }: { n: number; title: string; hint?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section className="k-form-section" aria-labelledby={id}>
      <div className="k-form-section-head">
        <span className="k-form-section-num" aria-hidden="true">{n}</span>
        <div>
          <h2 id={id} className="k-form-section-title">{title}</h2>
          {hint && <p className="k-helper" style={{ margin: "2px 0 0" }}>{hint}</p>}
        </div>
      </div>
      <div className="k-stack">{children}</div>
    </section>
  );
}
