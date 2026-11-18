import { describe, expect, it } from "vitest";
import { buildRows, mapHeaders, parseDate, parseTable, repeatsInFile } from "@/features/workers/importWorkers";

const skills = [
  { id: "s-mason", label: "Mason" },
  { id: "s-carp", label: "Carpenter" },
  { id: "s-weld", label: "Welder" },
];
const aliases = [{ alias: "karpintero", skill_id: "s-carp" }, { alias: "kantero", skill_id: "s-mason" }];

describe("parseTable", () => {
  it("reads CSV with quotes, commas and line breaks inside cells, and KREW's escaped cells", () => {
    expect(parseTable('﻿Name,Phone,Notes\r\n"Cruz, Juan","\'+63 917 000 1111","line one\nline ""two"""\r\n\r\n')).toEqual([
      ["Name", "Phone", "Notes"],
      ["Cruz, Juan", "+63 917 000 1111", 'line one\nline "two"'],
    ]);
  });

  it("reads cells pasted from Excel (tab-separated) and semicolon CSV", () => {
    expect(parseTable("Pangalan\tTrabaho\nJuan\tKarpintero\n")).toEqual([["Pangalan", "Trabaho"], ["Juan", "Karpintero"]]);
    expect(parseTable("Name;Skills\nAna;Mason")).toEqual([["Name", "Skills"], ["Ana", "Mason"]]);
  });
});

describe("mapHeaders", () => {
  it("recognises English, Filipino and KREW's own export headers, and lists the rest", () => {
    const m = mapHeaders(["Pangalan", "CP Number", "Bayan", "Trabaho", "Expected daily rate", "Own tools / PPE", "Needs confirmation", "Added"]);
    expect(m.columns).toEqual({ full_name: 0, phone: 1, city: 2, skills: 3, daily_rate: 4, has_own_tools: 5 });
    expect(m.ignored).toEqual(["Needs confirmation", "Added"]);
  });
});

describe("parseDate", () => {
  it("takes ISO, month/day/year and written dates; refuses impossible ones", () => {
    expect(parseDate("2027-05-01")).toBe("2027-05-01");
    expect(parseDate("5/1/2027")).toBe("2027-05-01");
    expect(parseDate("05/01/27")).toBe("2027-05-01");
    expect(parseDate("May 1, 2027")).toBe("2027-05-01");
    expect(parseDate("2/30/2027")).toBeNull();
    expect(parseDate("soon")).toBeNull();
  });
});

describe("buildRows", () => {
  const build = (text: string) => {
    const [headers, ...rows] = parseTable(text);
    return buildRows(rows, mapHeaders(headers), skills, aliases);
  };

  it("turns a row into a worker draft: skills by name or alias, city fills the province, lists and yes/no", () => {
    const [r] = build([
      "Name,Phone,City,Skills,Primary skill,Experience,Willing to travel,Availability,Available from,Daily rate,Own tools,Languages,Certifications",
      'Juan Dela Cruz,0917 000 1111,Capas,"Karpintero; Welder",Welder,5 yrs,Oo,Unavailable,6/15/2027,"₱850",Yes,"Tagalog, Kapampangan","NC II Welding (expires 2027-05-01); Safety Orientation"',
    ].join("\n"));
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.line).toBe(2);
    expect(r.draft).toMatchObject({
      full_name: "Juan Dela Cruz", phone: "0917 000 1111", city: "Capas", province: "Tarlac",
      skill_ids: ["s-carp", "s-weld"], primary_skill_id: "s-weld", experience_years: "5", willing_to_travel: true,
      availability: "unavailable", available_from: "2027-06-15", daily_rate: "850", has_own_tools: true,
      languages: ["Tagalog", "Kapampangan"],
      certifications: [{ name: "NC II Welding", expires_on: "2027-05-01" }, { name: "Safety Orientation", expires_on: "" }],
    });
  });

  it("imports a KREW export back as-is", () => {
    const [r] = build([
      '"Name","Phone","Email","City","Province","Skills","Primary skill","Experience (years)","Willing to travel","Availability","Available from","Availability confirmed","Needs confirmation","Current assignment","Expected daily rate","Own tools / PPE","Languages","Certifications"',
      '"Ana Reyes","\'+63 917 222 3333","ana@gmail.com","Capas","Tarlac","Carpenter; Mason","Mason","3","No","available","","2026-11-01","No","","700","No","Tagalog","First Aid (expires 2026-12-31)"',
    ].join("\n"));
    expect(r.errors).toEqual([]);
    expect(r.draft).toMatchObject({
      full_name: "Ana Reyes", phone: "+63 917 222 3333", email: "ana@gmail.com", skill_ids: ["s-carp", "s-mason"],
      primary_skill_id: "s-mason", willing_to_travel: false, availability: "available", daily_rate: "700",
      certifications: [{ name: "First Aid", expires_on: "2026-12-31" }],
    });
  });

  it("stops rows without a name or a known skill, and warns about what it skipped", () => {
    const rows = build("Name,Skills,Email,Daily rate\n,Mason,,\nPedro,Plumber,,\nMaria,\"Mason, Plumber\",not-an-email,depends");
    expect(rows.map((r) => r.errors)).toEqual([["No name"], ["None of its skills are in the skill list"], []]);
    expect(rows[2].warnings).toEqual([
      "Skipped skill not in the skill list: Plumber",
      "Skipped daily rate “depends”",
      "Skipped email “not-an-email”",
    ]);
    expect(rows[2].draft.email).toBe("");
  });

  it("finds rows that repeat a name and phone in the same file", () => {
    const rows = build("Name,Phone,Skills\nJuan Cruz,0917 000 1111,Mason\nJUAN CRUZ,+63 917 000 1111,Mason\nJuan Cruz,0918 000 2222,Mason");
    expect([...repeatsInFile(rows)]).toEqual([3]);
  });
});
