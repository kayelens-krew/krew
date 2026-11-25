import { describe, expect, it } from "vitest";
import { parseMessage, type SkillAlias } from "@/features/parser/parse";

// Mirrors a subset of the seeded aliases.
const aliases: SkillAlias[] = [
  ["welder", "W", "Welder"], ["welding", "W", "Welder"], ["manghihinang", "W", "Welder"],
  ["mason", "M", "Mason"], ["kantero", "M", "Mason"],
  ["carpenter", "C", "Carpenter"], ["karpintero", "C", "Carpenter"], ["panday", "C", "Carpenter"],
  ["electrician", "E", "Electrician"], ["tubero", "P", "Plumber"],
  ["operator", "O", "Heavy equipment operator"], ["heavy equipment operator", "O", "Heavy equipment operator"],
  ["helper", "L", "Laborer"],
].map(([alias, skill_id, label]) => ({ alias, skill_id, label }));

const MSG_DATE = "2026-10-05"; // a Monday

const warned = (r: ReturnType<typeof parseMessage>, field: string) => r.warnings.some((w) => w.field === field);

describe("parser — acceptance examples (docs/phases/02)", () => {
  it("Taglish intro: name, skill, experience, location; missing phone stays blank and flagged", () => {
    const r = parseMessage("ako si Juan Dela Cruz, welder 5 yrs, taga Pasig, available agad", MSG_DATE, aliases);
    expect(r.fields).toMatchObject({
      full_name: "Juan Dela Cruz", skill_ids: ["W"], experience_years: "5",
      city: "Pasig City", province: "Metro Manila", availability: "available", available_from: MSG_DATE, phone: "",
    });
    expect(warned(r, "phone")).toBe(true);
    expect(r.evidence.full_name).toMatch(/ako si Juan Dela Cruz/);
  });

  it("“next Monday” shows message date and interpreted date for confirmation", () => {
    const r = parseMessage("Hi I'm Mark Reyes, mason. Available next Monday. 0917-123-4567", MSG_DATE, aliases);
    expect(r.fields.available_from).toBe("2026-10-12");
    expect(r.dateInterpretation).toEqual({ phrase: "next monday", messageDate: MSG_DATE, interpreted: "2026-10-12" });
    expect(warned(r, "available_from")).toBe(true);
    expect(r.fields.phone).toBe("0917 123 4567");
  });

  it("ambiguous numeric dates stay unresolved and flagged", () => {
    const r = parseMessage("si Ana Lim po, carpenter, pwede ako 10/11", MSG_DATE, aliases);
    expect(r.fields.available_from).toBe("");
    expect(r.warnings.find((w) => w.field === "available_from")?.message).toMatch(/month\/day or day\/month/);
  });

  it("unrecognised wording keeps nothing invented and flags every gap", () => {
    const r = parseMessage("hello po interested po ako sa trabaho", MSG_DATE, aliases);
    expect(r.fields).toMatchObject({ full_name: "", phone: "", skill_ids: [], city: "", province: "", experience_years: "" });
    for (const f of ["full_name", "phone", "skill_ids", "city", "experience_years", "availability"]) {
      expect(warned(r, f), f).toBe(true);
    }
  });
});

describe("parser — details", () => {
  it("Filipino weekday and relative phrases use the message date, not the clock", () => {
    expect(parseMessage("pwede sa lunes", MSG_DATE, aliases).fields.available_from).toBe("2026-10-12");
    expect(parseMessage("available bukas", MSG_DATE, aliases).fields.available_from).toBe("2026-10-06");
    expect(parseMessage("sa susunod na linggo pwede na", MSG_DATE, aliases).fields.available_from).toBe("2026-10-12");
    expect(parseMessage("available this friday", MSG_DATE, aliases).fields.available_from).toBe("2026-10-09");
    expect(parseMessage("available in 3 days", "2026-12-30", aliases).fields.available_from).toBe("2027-01-02");
  });

  it("named dates: year inferred forward and flagged; explicit year trusted", () => {
    const r = parseMessage("available Oct 20", MSG_DATE, aliases);
    expect(r.fields.available_from).toBe("2026-10-20");
    expect(warned(r, "available_from")).toBe(true);
    expect(parseMessage("from 5 Jan", MSG_DATE, aliases).fields.available_from).toBe("2027-01-05");
    const explicit = parseMessage("start 2026-11-02", MSG_DATE, aliases);
    expect(explicit.fields.available_from).toBe("2026-11-02");
    expect(warned(explicit, "available_from")).toBe(false);
  });

  it("“may trabaho pa” is unavailable, not the month of May", () => {
    const r = parseMessage("si Pedro Santos, kantero, may trabaho pa ako ngayon", MSG_DATE, aliases);
    expect(r.fields.availability).toBe("unavailable");
    expect(r.fields.skill_ids).toEqual(["M"]);
  });

  it("Filipino “may 5 taon” is experience, not May 5", () => {
    const r = parseMessage("si Ben Torres, karpintero, may 5 taon na karanasan, available na", MSG_DATE, aliases);
    expect(r.fields.experience_years).toBe("5");
    expect(r.fields.available_from).toBe(MSG_DATE);
  });

  it("several phones or experience values are flagged, not guessed", () => {
    const r = parseMessage("0917 111 2222 / 0928 333 4444, 5 years welder, 10 years helper", MSG_DATE, aliases);
    expect(r.fields.phone).toBe("");
    expect(r.fields.experience_years).toBe("");
    expect(warned(r, "phone")).toBe(true);
    expect(warned(r, "experience_years")).toBe(true);
  });

  it("+63 numbers, emails and multiple skills", () => {
    const r = parseMessage("My name is Rosa Mae Garcia. Electrician and welder. +63 918 555 1234 rosa.g@example.com", MSG_DATE, aliases);
    expect(r.fields.phone).toBe("0918 555 1234");
    expect(r.fields.email).toBe("rosa.g@example.com");
    expect(r.fields.skill_labels.sort()).toEqual(["Electrician", "Welder"]);
  });

  it("longest alias wins (no duplicate skill from a sub-phrase)", () => {
    const r = parseMessage("heavy equipment operator ako", MSG_DATE, aliases);
    expect(r.fields.skill_ids).toEqual(["O"]);
  });

  it("accented and unaccented place names match; unknown places are kept but flagged", () => {
    expect(parseMessage("taga Paranaque po", MSG_DATE, aliases).fields).toMatchObject({ city: "Parañaque City", province: "Metro Manila" });
    const r = parseMessage("taga Barangay Sto Nino po ako", MSG_DATE, aliases);
    expect(r.fields.city).toBe("Barangay Sto Nino");
    expect(r.fields.province).toBe("");
    expect(warned(r, "city")).toBe(true);
  });

  it("reads places from the full PSGC list (KLICO)", () => {
    const at = (msg: string) => parseMessage(msg, MSG_DATE, aliases);
    // Any town, not only the big ones; "Angeles" finds Angeles City.
    expect(at("mason po, taga Pagsanjan").fields).toMatchObject({ city: "Pagsanjan", province: "Laguna" });
    expect(at("taga Angeles po").fields).toMatchObject({ city: "Angeles City", province: "Pampanga" });
    expect(at("taga Manila po").fields).toMatchObject({ city: "Manila", province: "Metro Manila" });
    // A province name alone is the province; with "City" it's the city.
    expect(at("taga Tarlac po").fields).toMatchObject({ city: "", province: "Tarlac" });
    expect(at("taga Tarlac City po").fields).toMatchObject({ city: "Tarlac City", province: "Tarlac" });
    // A town found in several provinces is settled by the province, or flagged.
    expect(at("taga San Jose, Tarlac").fields).toMatchObject({ city: "San Jose", province: "Tarlac" });
    const many = at("taga San Jose po");
    expect(many.fields).toMatchObject({ city: "San Jose", province: "" });
    expect(warned(many, "province")).toBe(true);
    // The sender's name isn't read as a town (Ramon is in Isabela).
    expect(at("ako si Ramon Cruz, welder").fields).toMatchObject({ city: "", province: "" });
  });

  it("treats input as plain data", () => {
    const r = parseMessage("ako si <script>alert(1)</script>", MSG_DATE, aliases);
    expect(r.fields.full_name).toBe("");
  });

  it("an age is not experience", () => {
    const r = parseMessage("si Lito Ramos, 45 years old, welder 12 years", MSG_DATE, aliases);
    expect(r.fields.experience_years).toBe("");
    expect(warned(r, "experience_years")).toBe(true);
  });
});
