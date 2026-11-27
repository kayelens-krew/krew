import { useState, type ReactNode } from "react";
import { Plus, X } from "lucide-react";

export interface SkillRow { skill_id: string; years: string }

interface Labels {
  skill: (i: number) => ReactNode;
  years: ReactNode;
  choose: string;
  add: string;
  remove: (i: number) => string;
  needed?: string;
  others?: string;
}

const STAFF_LABELS: Labels = {
  skill: (i) => (i === 0 ? "Main skill" : `Skill ${i + 1}`),
  years: "Years",
  choose: "Choose a skill",
  add: "Add another skill",
  remove: (i) => `Remove skill ${i + 1}`,
};

/**
 * Skills as rows: a dropdown and "how many years" each, plus "Add another skill".
 * `value` holds only the chosen rows; a blank row waiting for a choice lives here.
 * The first row is the main skill. A skill can be chosen once.
 */
export function SkillRowsField({ skills, value, onChange, idPrefix, needed, labels = STAFF_LABELS, invalid, max = 10 }: {
  skills: { id: string; label: string }[];
  value: SkillRow[];
  onChange: (rows: SkillRow[]) => void;
  idPrefix: string;
  /** Skills to list first, under their own heading (e.g. a project's still-needed skills). */
  needed?: Set<string>;
  labels?: Labels;
  invalid?: boolean;
  max?: number;
}) {
  const [blank, setBlank] = useState(value.length === 0 ? 1 : 0);
  const shown = value.length === 0 ? Math.max(blank, 1) : blank;
  const rows: SkillRow[] = [...value, ...Array.from({ length: shown }, () => ({ skill_id: "", years: "" }))];
  const first = needed && needed.size > 0 ? needed : null;

  const setRow = (i: number, next: SkillRow) => {
    if (i < value.length) {
      onChange(value.map((r, j) => (j === i ? next : r)));
    } else if (next.skill_id) {
      onChange([...value, next]);
      setBlank((b) => Math.max(0, b - 1));
    }
  };
  const remove = (i: number) => {
    if (i < value.length) onChange(value.filter((_, j) => j !== i));
    else setBlank((b) => Math.max(0, b - 1));
  };

  return (
    <div className="k-stack" style={{ gap: 12 }}>
      <ul className="k-skill-rows">
        {rows.map((r, i) => {
          const taken = new Set(value.filter((_, j) => j !== i).map((x) => x.skill_id));
          const opts = skills.filter((s) => !taken.has(s.id));
          const optionList = (list: typeof opts) => list.map((s) => <option key={s.id} value={s.id}>{s.label}</option>);
          return (
            <li key={i} className="k-skill-row">
              <div className="k-field">
                <label className="k-label" htmlFor={`${idPrefix}-skill-${i}`}>{labels.skill(i)}</label>
                <select id={`${idPrefix}-skill-${i}`} className="k-select" value={r.skill_id} aria-invalid={invalid && i === 0}
                  onChange={(e) => setRow(i, { ...r, skill_id: e.target.value })}>
                  <option value="">{labels.choose}</option>
                  {first ? (
                    <>
                      {opts.some((s) => first.has(s.id)) && <optgroup label={labels.needed ?? "Needed now"}>{optionList(opts.filter((s) => first.has(s.id)))}</optgroup>}
                      <optgroup label={labels.others ?? "Other skills"}>{optionList(opts.filter((s) => !first.has(s.id)))}</optgroup>
                    </>
                  ) : optionList(opts)}
                </select>
              </div>
              <div className="k-field">
                <label className="k-label" htmlFor={`${idPrefix}-years-${i}`}>{labels.years}</label>
                <input id={`${idPrefix}-years-${i}`} className="k-input" type="number" inputMode="decimal" min={0} max={70} step={0.5}
                  value={r.years} disabled={!r.skill_id} onChange={(e) => setRow(i, { ...r, years: e.target.value })} />
              </div>
              {rows.length > 1 ? (
                <button type="button" className="k-btn k-btn-ghost k-skill-row-remove" aria-label={labels.remove(i)} onClick={() => remove(i)}>
                  <X size={18} aria-hidden="true" />
                </button>
              ) : <span className="k-skill-row-remove" aria-hidden="true" />}
            </li>
          );
        })}
      </ul>
      {rows.length < Math.min(max, skills.length) && (
        <div>
          <button type="button" className="k-btn k-btn-outline k-skill-add" disabled={shown > 0 && value.length > 0}
            onClick={() => setBlank((b) => b + 1)}>
            <Plus size={16} aria-hidden="true" />{labels.add}
          </button>
        </div>
      )}
    </div>
  );
}

/** Rows from saved skill ids and {skill_id: years}, main skill first. */
export function rowsFrom(skillIds: string[], years: Record<string, string | number | null | undefined>, primary?: string): SkillRow[] {
  const ids = primary && skillIds.includes(primary) ? [primary, ...skillIds.filter((x) => x !== primary)] : skillIds;
  return ids.map((id) => ({ skill_id: id, years: years[id] == null ? "" : String(years[id]) }));
}

/** Skill ids and {skill_id: years} from rows (years only where typed). */
export function fromRows(rows: SkillRow[]) {
  return {
    skill_ids: rows.map((r) => r.skill_id),
    skill_years: Object.fromEntries(rows.filter((r) => r.years.trim()).map((r) => [r.skill_id, r.years.trim()])) as Record<string, string>,
  };
}
