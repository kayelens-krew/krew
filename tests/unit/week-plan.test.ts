import { describe, expect, it } from "vitest";
import { addDays, dayLabels, mondayOf, nextStatus, weekDays } from "@/features/workers/weekDates";

describe("week plan dates", () => {
  it("finds the Monday of any day, across months and years", () => {
    expect(mondayOf("2026-11-24")).toBe("2026-11-23"); // Tuesday
    expect(mondayOf("2026-11-23")).toBe("2026-11-23"); // Monday itself
    expect(mondayOf("2026-11-29")).toBe("2026-11-23"); // Sunday belongs to the week before
    expect(mondayOf("2027-01-01")).toBe("2026-12-28");
  });

  it("adds days and lists a week", () => {
    expect(addDays("2026-02-27", 2)).toBe("2026-03-01");
    expect(addDays("2026-11-23", -7)).toBe("2026-11-16");
    expect(weekDays("2026-11-23")).toEqual(["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29"]);
    expect(dayLabels("2026-11-23")).toEqual({ weekday: "Mon", date: "Nov 23" });
  });

  it("one tap moves through Free, Busy, On leave and back to not set", () => {
    expect(nextStatus(undefined)).toBe("free");
    expect(nextStatus("free")).toBe("busy");
    expect(nextStatus("busy")).toBe("leave");
    expect(nextStatus("leave")).toBeNull();
  });
});
