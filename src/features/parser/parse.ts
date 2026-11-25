/**
 * Deterministic, local parser for one informal applicant/worker message in English,
 * Filipino or Taglish. No network or AI. It only proposes values: everything is
 * reviewed by a person before saving, unknown fields stay blank, and anything
 * ambiguous is flagged instead of guessed.
 */
import { CITY_SPELLINGS, PROVINCES, findCity, isAmbiguousCity } from "@/lib/places";

export const PARSER_VERSION = "parser-1.0.0";

export interface SkillAlias {
  alias: string;
  skill_id: string;
  label: string;
}

export type ParsedField =
  | "full_name" | "phone" | "email" | "city" | "province" | "skill_ids"
  | "experience_years" | "availability" | "available_from";

export interface ParseWarning {
  field: ParsedField | "general";
  message: string;
}

export interface ParseResult {
  version: string;
  messageDate: string;
  fields: {
    full_name: string;
    phone: string;
    email: string;
    city: string;
    province: string;
    skill_ids: string[];
    skill_labels: string[];
    experience_years: string;
    availability: "available" | "unavailable" | "";
    available_from: string;
  };
  /** Source snippet for each extracted field. */
  evidence: Partial<Record<ParsedField, string>>;
  warnings: ParseWarning[];
  /** How a relative date was interpreted, shown to the reviewer for confirmation. */
  dateInterpretation?: { phrase: string; messageDate: string; interpreted: string };
}

const WEEKDAYS: Record<string, number> = {
  sunday: 0, sun: 0, linggo: 0,
  monday: 1, mon: 1, lunes: 1,
  tuesday: 2, tue: 2, tues: 2, martes: 2,
  wednesday: 3, wed: 3, miyerkules: 3, miyerkoles: 3,
  thursday: 4, thu: 4, thurs: 4, huwebes: 4,
  friday: 5, fri: 5, biyernes: 5, byernes: 5,
  saturday: 6, sat: 6, sabado: 6,
};

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, enero: 1, feb: 2, february: 2, pebrero: 2, mar: 3, march: 3, marso: 3,
  apr: 4, april: 4, abril: 4, may: 5, mayo: 5, jun: 6, june: 6, hunyo: 6, jul: 7, july: 7, hulyo: 7,
  aug: 8, august: 8, agosto: 8, sep: 9, sept: 9, september: 9, setyembre: 9, oct: 10, october: 10, oktubre: 10,
  nov: 11, november: 11, nobyembre: 11, dec: 12, december: 12, disyembre: 12,
};

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Lowercase, strip accents (ñ→n) so "Parañaque" and "paranaque" both match. */
function fold(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function addDays(ymd: string, n: number) {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function weekday(ymd: string) {
  return new Date(`${ymd}T00:00:00Z`).getUTCDay();
}

function validYmd(y: number, m: number, d: number) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

const pad = (n: number) => String(n).padStart(2, "0");

function titleCase(s: string) {
  return s.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, sep: string, c: string) => sep + c.toUpperCase())
    .replace(/\b(Dela|De|Del|Delos|De Los|Y)\b/g, (w) => w)
    .replace(/\bJr\b\.?/i, "Jr.").replace(/\bIii\b/, "III").replace(/\bIi\b/, "II");
}

// Words that end a name ("ako si Juan Dela Cruz, taga Pasig" / "si Juan po").
const NAME_STOP = /\s*(?:[,.;:!?\n(]|\s(?:po|taga|from|at|and|ako|i|im|i'm|my|age|edad|\d)\b)/i;

function extractName(text: string, evidence: ParseResult["evidence"]) {
  const patterns = [
    /\b(?:ako\s+(?:po\s+)?si|ako\s+po\s+ay\s+si|si)\s+([^\n]+)/i,
    /\bpangalan\s+(?:ko\s+)?(?:po\s+)?(?:ay|:)?\s*([^\n]+)/i,
    /\b(?:my\s+name\s+is|name\s*[:-]|i\s+am|i'm|im|this\s+is)\s+([^\n]+)/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (!m) continue;
    let rest = m[1];
    const stop = rest.search(NAME_STOP);
    if (stop >= 0) rest = rest.slice(0, stop);
    rest = rest.replace(/\s+po$/i, "").trim();
    const words = rest.split(/\s+/).filter(Boolean);
    // A name is 2–5 words of letters (allowing particles like "dela").
    if (words.length >= 2 && words.length <= 5 && words.every((w) => /^[\p{L}.'-]+$/u.test(w))) {
      evidence.full_name = m[0].slice(0, m[0].length - m[1].length) + rest;
      return titleCase(rest);
    }
  }
  return "";
}

function extractPhones(text: string) {
  const re = /(?:\+?63[\s-]?|0)9\d{2}[\s-]?\d{3}[\s-]?\d{4}\b/g;
  return [...text.matchAll(re)].map((m) => m[0].trim());
}

function normalizePhone(p: string) {
  const digits = p.replace(/\D/g, "");
  const local = digits.startsWith("63") ? `0${digits.slice(2)}` : digits;
  return `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}`;
}

function extractSkills(folded: string, aliases: SkillAlias[], evidence: ParseResult["evidence"]) {
  const found = new Map<string, string>();
  const snippets: string[] = [];
  // Longest aliases first so "heavy equipment operator" wins over "operator".
  const sorted = [...aliases].sort((a, b) => b.alias.length - a.alias.length);
  let text = folded;
  for (const a of sorted) {
    const re = new RegExp(`\\b${escapeRe(fold(a.alias))}\\b`, "i");
    const m = text.match(re);
    if (m) {
      if (!found.has(a.skill_id)) {
        found.set(a.skill_id, a.label);
        snippets.push(m[0]);
      }
      // Blank the match so a shorter alias inside it doesn't add a second skill.
      text = text.replace(re, " ".repeat(m[0].length));
    }
  }
  if (snippets.length) evidence.skill_ids = snippets.join(", ");
  return { ids: [...found.keys()], labels: [...found.values()] };
}

function extractExperience(text: string, evidence: ParseResult["evidence"], warnings: ParseWarning[]) {
  const re = /(\d{1,2}(?:\.\d)?)\s*(?:\+\s*)?(?:yrs?|years?|taon|yr\.?s?)\b(?:\s*(?:na|of)?\s*(?:exp(?:erience)?|karanasan))?/gi;
  const hits = [...text.matchAll(re)];
  const alt = text.match(/\b(?:exp(?:erience)?|karanasan)\s*[:-]?\s*(\d{1,2}(?:\.\d)?)\b/i);
  if (hits.length === 0 && alt) {
    evidence.experience_years = alt[0];
    return alt[1];
  }
  if (hits.length === 0) return "";
  const values = [...new Set(hits.map((h) => Number(h[1])))];
  if (values.length > 1) {
    warnings.push({ field: "experience_years", message: `Several year amounts found (${values.join(", ")}). Check which is experience.` });
    return "";
  }
  if (values[0] > 60) {
    warnings.push({ field: "experience_years", message: "That looks like an age, not experience. Check it." });
    return "";
  }
  evidence.experience_years = hits[0][0];
  return String(values[0]);
}

function extractLocation(text: string, fullName: string, evidence: ParseResult["evidence"], warnings: ParseWarning[]) {
  // The sender's own name isn't a place ("Ramon", "Lopez" and "Santiago" are towns too).
  let folded = fold(text);
  if (fullName) folded = folded.replace(fold(fullName), (m) => " ".repeat(m.length));
  const provinceKeys = new Set(PROVINCES.map(fold));
  let city = "";
  let province = "";
  for (const p of [...PROVINCES].sort((a, b) => b.length - a.length)) {
    const m = folded.match(new RegExp(`\\b${escapeRe(fold(p))}\\b`));
    if (m) {
      province = p;
      evidence.province = text.substr(m.index!, m[0].length);
      break;
    }
  }
  for (const { text: spelling } of CITY_SPELLINGS) {
    const f = fold(spelling);
    // "Tarlac" or "Quezon" alone means the province; "Tarlac City" is the city.
    if (provinceKeys.has(f)) continue;
    // Very short names ("Bay", "Real") count only after "taga", "sa", "from" or "in".
    const cue = f.length <= 4 ? "(?:taga|sa|from|in)\\s+" : "";
    const m = folded.match(new RegExp(`\\b${cue}(${escapeRe(f)})\\b`));
    if (!m) continue;
    const at = m.index! + m[0].length - m[1].length;
    const here = province ? findCity(spelling, province) : null;
    const only = findCity(spelling);
    if (here) {
      city = here.city;
    } else if (only) {
      if (province) warnings.push({ field: "province", message: `Message mentions ${province} but ${only.city} is in ${only.province}. Check the location.` });
      city = only.city;
      province = only.province;
    } else if (isAmbiguousCity(spelling)) {
      city = titleCase(spelling);
      warnings.push({ field: "province", message: `There’s a ${city} in several provinces. Choose the province.` });
    } else {
      continue;
    }
    evidence.city = text.substr(at, m[1].length);
    break;
  }
  if (!city && !province) {
    // A location phrase we don't recognise: keep it for review rather than drop it.
    const m = text.match(/\b(?:taga|from|nakatira\s+sa|located\s+(?:in|at)|location\s*[:-]|address\s*[:-]|lives\s+in)\s+([\p{L}\s.'-]{2,40}?)(?=[,.;\n]|\s+(?:po|ako|available|pwede|\d)|$)/iu);
    if (m) {
      city = titleCase(m[1].trim());
      evidence.city = m[0];
      warnings.push({ field: "city", message: `“${city}” isn’t in the place list. Check the spelling and add the province.` });
    }
  }
  return { city, province };
}

function resolveAvailability(text: string, messageDate: string, result: ParseResult) {
  const t = fold(text);
  const { evidence, warnings } = result;
  const flagRelative = (phrase: string, interpreted: string) => {
    result.dateInterpretation = { phrase, messageDate, interpreted };
    warnings.push({ field: "available_from", message: `“${phrase}” read as ${interpreted} from the message date ${messageDate}. Confirm it.` });
  };

  const unavailable = t.match(/\b(not\s+available|hindi\s+(?:pa\s+)?(?:available|pwede|pede)|busy|may\s+(?:trabaho|project|projek)\s+pa|currently\s+(?:working|employed)|wala\s+pa\s*ng\s+bakante)\b/);
  const available = t.match(/\b(available\s+(?:agad|now|na|anytime|kahit\s+kailan|immediately|asap)|pwede\s+(?:na|agad)|pede\s+(?:na|agad)|ready\s+to\s+work|available\s+po|available|asap|immediately)\b/);

  if (unavailable) {
    evidence.availability = unavailable[0];
    result.fields.availability = "unavailable";
    warnings.push({ field: "availability", message: "Message says they’re not available now. Check when they will be." });
  } else if (available) {
    evidence.availability = available[0];
    result.fields.availability = "available";
  }

  // Dates: explicit first, then relative phrases (always flagged for confirmation).
  const iso = text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (iso && validYmd(+iso[1], +iso[2], +iso[3])) {
    result.fields.available_from = iso[0];
    evidence.available_from = iso[0];
    return;
  }
  // "<day> <month>" or "<month> <day>" with a real month name (so "from 5" isn't a date).
  const mon = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join("|");
  const namedRe = new RegExp(
    `\\b(\\d{1,2})\\s+(${mon})\\.?(?:\\s*,?\\s*(20\\d{2}))?\\b|\\b(${mon})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*,?\\s*(20\\d{2}))?\\b`, "g");
  for (const named of t.matchAll(namedRe)) {
    const day = Number(named[1] ?? named[5]);
    const monName = named[2] ?? named[4];
    const year = named[3] ?? named[6];
    const month = MONTHS[monName];
    // Filipino "may" means "has": "may 5 taon na karanasan" is experience, not May 5.
    const after = t.slice((named.index ?? 0) + named[0].length);
    if (named[4] === "may" && /^\s*(?:yrs?|years?|taon)\b/.test(after)) continue;
    if (month) {
      let y = year ? Number(year) : Number(messageDate.slice(0, 4));
      if (!year && `${y}-${pad(month)}-${pad(day)}` < messageDate) y += 1;
      if (validYmd(y, month, day)) {
        const ymd = `${y}-${pad(month)}-${pad(day)}`;
        result.fields.available_from = ymd;
        evidence.available_from = named[0];
        if (!year) warnings.push({ field: "available_from", message: `No year given; read as ${ymd}. Confirm it.` });
        return;
      }
    }
  }
  const numeric = t.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (numeric) {
    const a = +numeric[1];
    const b = +numeric[2];
    evidence.available_from = numeric[0];
    if (a !== b && a <= 12 && b <= 12) {
      warnings.push({ field: "available_from", message: `“${numeric[0]}” could be month/day or day/month. Enter the date yourself.` });
      return;
    }
    warnings.push({ field: "available_from", message: `Found the date “${numeric[0]}”. Enter it in the date field after checking.` });
    return;
  }

  const rel: [RegExp, (m: RegExpMatchArray) => string][] = [
    [/\b(?:in|after)\s+(\d{1,2})\s+days?\b|\bpagkalipas\s+ng\s+(\d{1,2})\s+araw\b/, (m) => addDays(messageDate, Number(m[1] ?? m[2]))],
    [/\b(?:next\s+week|next\s+wk|sa\s+susunod\s+na\s+linggo|susunod\s+na\s+linggo|nextweek)\b/, () => {
      const wd = weekday(messageDate);
      return addDays(messageDate, ((8 - wd) % 7) || 7);
    }],
    [/\b(?:next|sa\s+susunod\s+na|this|sa|ngayong|on)\s+(monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thu|friday|fri|saturday|sat|sunday|lunes|martes|miyerkules|miyerkoles|huwebes|biyernes|byernes|sabado)\b/, (m) => {
      const target = WEEKDAYS[m[1]];
      const diff = (target - weekday(messageDate) + 7) % 7 || 7;
      return addDays(messageDate, diff);
    }],
    [/\b(?:tomorrow|bukas)\b/, () => addDays(messageDate, 1)],
    [/\b(?:today|ngayon(?:g\s+araw)?|agad|now|immediately|asap|kahit\s+kailan|anytime|(?:available|pwede|pede)\s+na)\b/, () => messageDate],
  ];
  for (const [re, fn] of rel) {
    const m = t.match(re);
    if (m) {
      const ymd = fn(m);
      result.fields.available_from = ymd;
      evidence.available_from = m[0];
      if (ymd !== messageDate) flagRelative(m[0], ymd);
      return;
    }
  }
}

/**
 * Parse one message. `messageDate` (YYYY-MM-DD, Manila) is required: relative dates
 * are interpreted from it, never from the current clock.
 */
export function parseMessage(text: string, messageDate: string, aliases: SkillAlias[]): ParseResult {
  const result: ParseResult = {
    version: PARSER_VERSION,
    messageDate,
    fields: {
      full_name: "", phone: "", email: "", city: "", province: "", skill_ids: [], skill_labels: [],
      experience_years: "", availability: "", available_from: "",
    },
    evidence: {},
    warnings: [],
  };
  const clean = text.replace(/\r\n?/g, "\n").trim();
  if (!clean) {
    result.warnings.push({ field: "general", message: "The message is empty." });
    return result;
  }
  const { evidence, warnings, fields } = result;

  fields.full_name = extractName(clean, evidence);

  const phones = [...new Set(extractPhones(clean).map(normalizePhone))];
  if (phones.length === 1) {
    fields.phone = phones[0];
    evidence.phone = extractPhones(clean)[0];
  } else if (phones.length > 1) {
    warnings.push({ field: "phone", message: `Several phone numbers found (${phones.join(", ")}). Choose one.` });
  }

  const emails = clean.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? [];
  if (emails.length === 1) {
    fields.email = emails[0].toLowerCase();
    evidence.email = emails[0];
  } else if (emails.length > 1) {
    warnings.push({ field: "email", message: "Several email addresses found. Choose one." });
  }

  const skills = extractSkills(fold(clean), aliases, evidence);
  fields.skill_ids = skills.ids;
  fields.skill_labels = skills.labels;

  fields.experience_years = extractExperience(clean, evidence, warnings);

  const loc = extractLocation(clean, fields.full_name, evidence, warnings);
  fields.city = loc.city;
  fields.province = loc.province;

  resolveAvailability(clean, messageDate, result);

  const missing: [ParsedField, string][] = [
    ["full_name", "No name found. Enter it from the message."],
    ["phone", "No phone number found."],
    ["skill_ids", "No known skill found. Pick the skill yourself."],
    ["city", "No location found."],
    ["experience_years", "No experience amount found."],
    ["availability", "Availability isn’t stated. Confirm it with the worker."],
  ];
  for (const [field, message] of missing) {
    const empty = field === "skill_ids" ? fields.skill_ids.length === 0
      : field === "city" ? !fields.city && !fields.province
        : !fields[field as keyof typeof fields];
    if (empty && !warnings.some((w) => w.field === field)) warnings.push({ field, message });
  }
  return result;
}
