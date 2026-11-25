import { Link } from "react-router-dom";
import { ChevronRight, CircleAlert, CircleCheck, Clock, Flag, HardHat, ThumbsUp, type LucideIcon } from "lucide-react";

/** The counts every staffing view needs: asked for, and where each reserved worker stands. */
export interface StaffingCounts {
  skill_label: string;
  headcount: number;
  proposed: number;
  confirmed: number;
  deployed: number;
  /** Finished the job. They still count toward the need, so it doesn't reopen. */
  completed: number;
  gap: number;
}

/** Stages in the order the bar fills: done first, then on site, confirmed, proposed. */
const STAGES: { key: "completed" | "deployed" | "confirmed" | "proposed"; label: string; icon: LucideIcon }[] = [
  { key: "completed", label: "done", icon: Flag },
  { key: "deployed", label: "deployed", icon: HardHat },
  { key: "confirmed", label: "confirmed", icon: ThumbsUp },
  { key: "proposed", label: "proposed", icon: Clock },
];

/** A pill with an icon instead of the dot: short, filled or reserved. */
export function NeedPill({ s }: { s: StaffingCounts }) {
  const filled = s.confirmed + s.deployed + s.completed >= s.headcount;
  const [tone, Icon, text] = s.gap > 0 ? ["error", CircleAlert, `${s.gap} short`] as const
    : filled ? ["success", CircleCheck, "Filled"] as const
    : ["warning", Clock, "Reserved"] as const;
  return <span className={`k-pill k-pill-icon k-pill-${tone}`}><Icon size={14} aria-hidden="true" />{text}</span>;
}

/**
 * One bar segment per requested worker, coloured by where that worker stands; empty
 * segments are the workers still missing. Up to 12 segments, then a proportional bar.
 */
export function StaffingBar({ s }: { s: StaffingCounts }) {
  const total = Math.max(s.headcount, s.completed + s.deployed + s.confirmed + s.proposed, 1);
  const parts = [...STAGES.map((st) => ({ key: st.key, n: s[st.key] })), { key: "missing", n: s.gap }];
  if (total <= 12) {
    const cells = parts.flatMap((p) => Array.from({ length: p.n }, () => p.key));
    while (cells.length < total) cells.push("missing");
    return <span className="k-meter" aria-hidden="true">{cells.map((k, i) => <span key={i} className={`k-meter-${k}`} />)}</span>;
  }
  return (
    <span className="k-meter k-meter-flow" aria-hidden="true">
      {parts.filter((p) => p.n > 0).map((p) => <span key={p.key} className={`k-meter-${p.key}`} style={{ flexGrow: p.n }} />)}
    </span>
  );
}

/** "3 deployed, 1 proposed, 2 missing of 6", the line screen readers hear instead of the bar. */
export function staffingSummary(s: StaffingCounts) {
  const bits = STAGES.filter((st) => s[st.key] > 0).map((st) => `${s[st.key]} ${st.label}`);
  if (s.gap > 0) bits.push(`${s.gap} missing`);
  return `${bits.join(", ") || "none yet"} of ${s.headcount}`;
}

/** Icon counts for the stages that have someone in them. */
export function StageCounts({ s }: { s: StaffingCounts }) {
  const used = STAGES.filter((st) => s[st.key] > 0);
  if (used.length === 0) return <span className="k-stage-none">No one assigned yet</span>;
  return (
    <span className="k-stages">
      {used.map(({ key, label, icon: Icon }) => (
        <span key={key} className={`k-stage k-stage-${key}`} title={`${s[key]} ${label}`}>
          <Icon size={14} aria-hidden="true" />{s[key]}<span className="sr-only"> {label}</span>
        </span>
      ))}
    </span>
  );
}

/**
 * One staffing need, read at a glance: the skill and "filled / needed", a bar with one
 * segment per worker, icon counts per stage, and a short / filled pill. With `to`, the
 * whole line is a link (Find workers, or the project) and ends in a chevron.
 */
export function StaffingLine({ s, to, title }: { s: StaffingCounts; to?: string; title?: string }) {
  const covered = s.completed + s.deployed + s.confirmed + s.proposed;
  const body = (
    <>
      <span className="k-need-head">
        <strong>{s.skill_label}</strong>
        <span className="k-need-count" aria-hidden="true">{Math.min(covered, s.headcount)}/{s.headcount}</span>
        <span className="sr-only">: {staffingSummary(s)}</span>
        <NeedPill s={s} />
      </span>
      <StaffingBar s={s} />
      <StageCounts s={s} />
    </>
  );
  return (
    <li className="k-need">
      {to
        ? <Link className="k-need-link" to={to} title={title}><span className="k-need-body">{body}</span><ChevronRight size={18} className="k-need-chevron" aria-hidden="true" /></Link>
        : <span className="k-need-body">{body}</span>}
    </li>
  );
}

/** Key for the bar colours and stage icons; shown once per screen. */
export function StaffingLegend() {
  return (
    <p className="k-legend" aria-hidden="true">
      <span><i className="k-meter-completed" /><Flag size={13} />Done</span>
      <span><i className="k-meter-deployed" /><HardHat size={13} />Deployed</span>
      <span><i className="k-meter-confirmed" /><ThumbsUp size={13} />Confirmed</span>
      <span><i className="k-meter-proposed" /><Clock size={13} />Proposed</span>
      <span><i className="k-meter-missing" />Still needed</span>
    </p>
  );
}
