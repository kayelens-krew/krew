import { describe, expect, it } from "vitest";
import { onSiteDays } from "@/lib/time";
import { dateRange } from "@/features/workers/PastJobsPanel";

describe("onSiteDays", () => {
  const none = { deployed_at: null, completed_at: null, cancelled_at: null };

  it("is null until the worker is deployed", () => {
    expect(onSiteDays(none)).toBeNull();
  });

  it("counts both the first and last Manila day", () => {
    // Deployed 8 AM Manila Nov 3, completed 5 PM Manila Nov 20 → 18 days.
    expect(onSiteDays({ ...none, deployed_at: "2026-11-03T00:00:00Z", completed_at: "2026-11-20T09:00:00Z" })).toBe(18);
  });

  it("uses the Manila calendar, not UTC", () => {
    // 11 PM UTC Nov 2 is already Nov 3 in Manila, the same day it ended.
    expect(onSiteDays({ ...none, deployed_at: "2026-11-02T23:00:00Z", cancelled_at: "2026-11-03T05:00:00Z" })).toBe(1);
  });

  it("runs to today while still deployed", () => {
    expect(onSiteDays({ ...none, deployed_at: "2026-11-10T02:00:00Z" }, new Date("2026-11-17T02:00:00Z"))).toBe(8);
  });
});

describe("dateRange", () => {
  it("describes whichever dates were given", () => {
    expect(dateRange("2024-01-15", "2024-03-01")).toBe("Jan 15, 2024 – Mar 1, 2024");
    expect(dateRange("2024-01-15", null)).toBe("From Jan 15, 2024");
    expect(dateRange(null, "2024-03-01")).toBe("Until Mar 1, 2024");
    expect(dateRange(null, null)).toBe("");
  });
});
