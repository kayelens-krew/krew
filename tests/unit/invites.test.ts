import { describe, expect, it } from "vitest";
import { parseEmailList } from "@/lib/invites";

describe("parseEmailList (Invite people)", () => {
  it("takes one per line or separated by commas, semicolons or spaces; lowercases and drops repeats", () => {
    expect(parseEmailList("Maria.Cruz@Gmail.com\njose@gmail.com, ana@yahoo.com; ben@outlook.ph  maria.cruz@gmail.com")).toEqual({
      valid: ["maria.cruz@gmail.com", "jose@gmail.com", "ana@yahoo.com", "ben@outlook.ph"],
      invalid: [],
    });
  });

  it("keeps only the address from Gmail-style \"Name <address>\" entries", () => {
    expect(parseEmailList('Maria Cruz <maria@gmail.com>, "Reyes, Jose" <jose@gmail.com>\n<ana@gmail.com>')).toEqual({
      valid: ["maria@gmail.com", "jose@gmail.com", "ana@gmail.com"],
      invalid: [],
    });
  });

  it("lists what isn't an email address", () => {
    expect(parseEmailList("maria@gmail.com, maria, @gmail.com, jose@gmail, a@b.c")).toEqual({
      valid: ["maria@gmail.com"],
      invalid: ["maria", "@gmail.com", "jose@gmail", "a@b.c"],
    });
    expect(parseEmailList("  \n , ")).toEqual({ valid: [], invalid: [] });
  });
});
