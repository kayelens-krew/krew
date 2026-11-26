import type { SkillRef } from "./api";

export function SkillBadges({ skills, highlight }: { skills: SkillRef[]; highlight?: string[] }) {
  if (!skills.length) return <span className="k-helper">No skills recorded</span>;
  return (
    <span className="k-skills">
      {skills.map((s) => (
        <span key={s.id} className={`k-badge${highlight?.includes(s.id) ? " k-badge-primary" : ""}`}>
          {s.label}{s.years != null && <span className="k-badge-years"> · {s.years} {Number(s.years) === 1 ? "yr" : "yrs"}</span>}
          {s.primary && <span className="sr-only"> (primary)</span>}
        </span>
      ))}
    </span>
  );
}
