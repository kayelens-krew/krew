/**
 * Import workers from a spreadsheet: a CSV file, or cells copied from Excel or Google
 * Sheets (tab-separated). The first row is the headers. Columns are recognised by name,
 * in English or Filipino, and KREW's own CSV export imports back as-is. Pure functions,
 * so the whole mapping is unit-tested (tests/unit/import-workers.test.ts).
 */
import { CITY_PROVINCE } from "@/lib/places";
import { emptyDraft, type WorkerDraft } from "./api";

export const MAX_IMPORT_ROWS = 500;

export type Field =
  | "full_name" | "phone" | "email" | "city" | "province" | "skills" | "primary_skill" | "experience_years"
  | "willing_to_travel" | "availability" | "available_from" | "daily_rate" | "has_own_tools" | "languages"
  | "certifications" | "emergency_contact_name" | "emergency_contact_phone" | "notes";

export const fieldLabel: Record<Field, string> = {
  full_name: "Name", phone: "Phone", email: "Email", city: "City", province: "Province", skills: "Skills",
  primary_skill: "Primary skill", experience_years: "Experience (years)", willing_to_travel: "Willing to travel",
  availability: "Availability", available_from: "Available from", daily_rate: "Expected daily rate",
  has_own_tools: "Own tools / PPE", languages: "Languages", certifications: "Certifications",
  emergency_contact_name: "Emergency contact", emergency_contact_phone: "Emergency contact phone", notes: "Notes",
};

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Header names people use, folded (lowercase, no accents or punctuation). */
const HEADERS: Record<Field, string[]> = {
  full_name: ["name", "full name", "worker", "worker name", "pangalan", "buong pangalan", "complete name"],
  phone: ["phone", "mobile", "mobile number", "cellphone", "cellphone number", "cp", "cp number", "contact", "contact number", "phone number", "number", "numero"],
  email: ["email", "e mail", "email address"],
  city: ["city", "municipality", "town", "city municipality", "bayan", "lungsod"],
  province: ["province", "probinsya", "lalawigan"],
  skills: ["skills", "skill", "trade", "trades", "position", "job", "work", "trabaho", "kasanayan"],
  primary_skill: ["primary skill", "main skill", "main trade"],
  experience_years: ["experience", "experience years", "years of experience", "years", "taon"],
  willing_to_travel: ["willing to travel", "can travel", "travel"],
  availability: ["availability", "status"],
  available_from: ["available from", "available on", "start date", "available date"],
  daily_rate: ["expected daily rate", "daily rate", "rate", "rate per day", "sahod", "arawang sahod"],
  has_own_tools: ["own tools ppe", "own tools", "has own tools", "tools", "ppe"],
  languages: ["languages", "language", "wika"],
  certifications: ["certifications", "certification", "certificates", "tesda", "nc"],
  emergency_contact_name: ["emergency contact", "emergency contact name", "contact person"],
  emergency_contact_phone: ["emergency contact phone", "emergency contact number", "emergency number"],
  notes: ["notes", "remarks", "note", "comments"],
};
const HEADER_FIELD = new Map<string, Field>(
  (Object.entries(HEADERS) as [Field, string[]][]).flatMap(([f, names]) => names.map((n) => [n, f] as [string, Field])));

/** Rows of cells. Tab-separated when the first line has a tab (pasted cells), otherwise CSV. */
export function parseTable(input: string): string[][] {
  // Drop the byte-order mark Excel and KREW's export put at the start.
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const sep = firstLine.includes("\t") ? "\t" : firstLine.split(";").length > firstLine.split(",").length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  // KREW's export prefixes formula-like cells with an apostrophe; take it off again.
  return rows
    .map((r) => r.map((c) => c.trim().replace(/^'(?=[=+\-@])/, "")))
    .filter((r) => r.some((c) => c !== ""));
}

export interface Mapping {
  /** Column index for each recognised field. */
  columns: Partial<Record<Field, number>>;
  /** Header names KREW doesn't use (shown so nobody wonders where they went). */
  ignored: string[];
}

export function mapHeaders(headers: string[]): Mapping {
  const columns: Partial<Record<Field, number>> = {};
  const ignored: string[] = [];
  headers.forEach((h, i) => {
    const f = HEADER_FIELD.get(fold(h));
    if (f && columns[f] === undefined) columns[f] = i;
    else if (h.trim()) ignored.push(h.trim());
  });
  return { columns, ignored };
}

export interface SkillLookup { id: string; label: string }

export interface ImportRow {
  /** Row number in the spreadsheet (headers are row 1). */
  line: number;
  draft: WorkerDraft;
  /** Problems that stop this row from being imported. */
  errors: string[];
  /** Things that were skipped or guessed; the row still imports. */
  warnings: string[];
}

const splitList = (v: string) => v.split(/\s*[;\n]\s*|\s*,\s*(?![^(]*\))/).map((x) => x.trim()).filter(Boolean);
const yes = (v: string) => /^(y|yes|oo|true|1|x|✓)$/i.test(v.trim());
const no = (v: string) => /^(n|no|hindi|false|0)$/i.test(v.trim());

/** "2027-05-01", "05/01/2027" (month first, as Excel in the Philippines writes it), "May 1, 2027". */
export function parseDate(v: string): string | null {
  const s = v.trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (m) return ymd(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[1], +m[2]);
  const t = Date.parse(s);
  if (!Number.isNaN(t)) { const d = new Date(t); return ymd(d.getFullYear(), d.getMonth() + 1, d.getDate()); }
  return null;
}
function ymd(y: number, mo: number, d: number) {
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

const number = (v: string) => v.replace(/[₱,\s]|php|pesos?|\/day|per day|yrs?|years?|taon/gi, "");

/**
 * Turns the spreadsheet rows (after the header) into worker drafts. `aliases` maps
 * folded skill names and aliases to skills, as the message parser does.
 */
export function buildRows(rows: string[][], mapping: Mapping, skills: SkillLookup[], aliases: { alias: string; skill_id: string }[]): ImportRow[] {
  const bySkillName = new Map<string, SkillLookup>();
  for (const s of skills) bySkillName.set(fold(s.label), s);
  for (const a of aliases) {
    const s = skills.find((x) => x.id === a.skill_id);
    if (s && !bySkillName.has(fold(a.alias))) bySkillName.set(fold(a.alias), s);
  }
  const cities = new Map(Object.entries(CITY_PROVINCE).map(([c, p]) => [fold(c), { city: c, province: p }]));
  const col = (r: string[], f: Field) => { const i = mapping.columns[f]; return i === undefined ? "" : (r[i] ?? "").trim(); };

  return rows.map((r, idx) => {
    const d = emptyDraft();
    const errors: string[] = [];
    const warnings: string[] = [];
    d.full_name = col(r, "full_name").replace(/\s+/g, " ");
    d.phone = col(r, "phone");
    d.email = col(r, "email");
    d.notes = col(r, "notes");
    d.emergency_contact_name = col(r, "emergency_contact_name");
    d.emergency_contact_phone = col(r, "emergency_contact_phone");

    // Place: a known city fills in its province.
    d.city = col(r, "city");
    d.province = col(r, "province");
    const known = cities.get(fold(d.city));
    if (known) {
      d.city = known.city;
      if (!d.province) d.province = known.province;
    }

    // Skills: by name or any alias in the skill dictionary.
    const unknown: string[] = [];
    for (const name of splitList(col(r, "skills"))) {
      const s = bySkillName.get(fold(name));
      if (!s) unknown.push(name);
      else if (!d.skill_ids.includes(s.id)) d.skill_ids.push(s.id);
    }
    const primary = bySkillName.get(fold(col(r, "primary_skill")));
    if (primary) {
      if (!d.skill_ids.includes(primary.id)) d.skill_ids.unshift(primary.id);
      d.primary_skill_id = primary.id;
    } else if (col(r, "primary_skill")) unknown.push(col(r, "primary_skill"));
    if (unknown.length) warnings.push(`Skipped skill${unknown.length === 1 ? "" : "s"} not in the skill list: ${unknown.join(", ")}`);

    const exp = number(col(r, "experience_years"));
    if (exp) {
      if (/^\d+(\.\d+)?$/.test(exp) && +exp <= 60) d.experience_years = exp;
      else warnings.push(`Skipped experience “${col(r, "experience_years")}”`);
    }
    const rate = number(col(r, "daily_rate"));
    if (rate) {
      if (/^\d+(\.\d+)?$/.test(rate) && +rate <= 100000) d.daily_rate = rate;
      else warnings.push(`Skipped daily rate “${col(r, "daily_rate")}”`);
    }
    const travel = col(r, "willing_to_travel");
    if (travel) { if (yes(travel)) d.willing_to_travel = true; else if (!no(travel)) warnings.push(`Skipped willing to travel “${travel}”`); }
    const tools = col(r, "has_own_tools");
    if (tools) { if (yes(tools)) d.has_own_tools = true; else if (!no(tools)) warnings.push(`Skipped own tools “${tools}”`); }

    const avail = fold(col(r, "availability"));
    if (avail) {
      if (/^(available|yes|free|bakante|pwede)/.test(avail)) d.availability = "available";
      else if (/^(unavailable|not available|busy|no|hindi)/.test(avail)) d.availability = "unavailable";
      else if (/^inactive/.test(avail)) d.availability = "inactive";
      else warnings.push(`Skipped availability “${col(r, "availability")}”; set to Available`);
    }
    const from = col(r, "available_from");
    if (from) { const v = parseDate(from); if (v) d.available_from = v; else warnings.push(`Skipped available-from date “${from}”`); }

    d.languages = splitList(col(r, "languages")).slice(0, 12);
    for (const c of splitList(col(r, "certifications")).slice(0, 20)) {
      const m = c.match(/^(.*?)\s*\((?:expires|until|valid until|exp\.?)\s*([^)]*)\)\s*$/i);
      if (m) {
        const v = parseDate(m[2]);
        if (!v) warnings.push(`Kept ${m[1]} without its expiry date “${m[2]}”`);
        d.certifications.push({ name: m[1], expires_on: v ?? "" });
      } else d.certifications.push({ name: c, expires_on: "" });
    }

    if (!d.full_name) errors.push("No name");
    if (d.skill_ids.length === 0) errors.push(unknown.length ? "None of its skills are in the skill list" : "No skill");
    if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email)) { warnings.push(`Skipped email “${d.email}”`); d.email = ""; }
    return { line: idx + 2, draft: d, errors, warnings };
  });
}

/** Rows that repeat an earlier row's name and phone in the same file. */
export function repeatsInFile(rows: ImportRow[]): Set<number> {
  const seen = new Set<string>();
  const repeats = new Set<number>();
  for (const r of rows) {
    const key = `${fold(r.draft.full_name)}|${r.draft.phone.replace(/\D/g, "").slice(-10)}`;
    if (!r.draft.full_name) continue;
    if (seen.has(key)) repeats.add(r.line);
    seen.add(key);
  }
  return repeats;
}
