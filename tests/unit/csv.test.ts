import { describe, expect, it } from "vitest";
import { csvCell, toCsv } from "@/lib/csv";

describe("CSV export", () => {
  it.each([
    ["=HYPERLINK(\"http://x\")", `"'=HYPERLINK(""http://x"")"`],
    ["+639171234567", `"'+639171234567"`],
    ["-5", `"'-5"`],
    ["@SUM(A1)", `"'@SUM(A1)"`],
    ["\tcmd", `"'\tcmd"`],
    ["Juan Dela Cruz", `"Juan Dela Cruz"`],
    ["Parañaque", `"Parañaque"`],
    ["a,b\nc", `"a,b\nc"`],
  ])("escapes %j", (input, out) => expect(csvCell(input)).toBe(out));

  it("formats empty values and booleans", () => {
    expect(csvCell(null)).toBe('""');
    expect(csvCell(true)).toBe('"Yes"');
  });

  it("builds rows with a BOM and CRLF", () => {
    expect(toCsv(["Name"], [["A"], ["B"]])).toBe('﻿"Name"\r\n"A"\r\n"B"');
  });
});
