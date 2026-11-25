import { describe, expect, it } from "vitest";
import { safeNext } from "@/lib/nav";
import { availabilityView } from "@/lib/availability";
import { isPrivilegedKey } from "@/lib/supabase";
import { daysAgoText, manilaDate } from "@/lib/time";
import { citiesForProvince, findCity, PROVINCES } from "@/lib/places";

describe("safeNext (post sign-in redirect)", () => {
  it.each([
    ["/workers?skill=1", "/workers?skill=1"],
    ["%2Fworkers%2Fabc", "/workers/abc"],
    ["https://evil.example", "/"],
    ["//evil.example", "/"],
    ["/\\evil.example", "/"],
    ["%2F%5Cevil.example", "/"],
    ["/sign-in?next=/x", "/"],
    ["javascript:alert(1)", "/"],
    ["/ok\nSet-Cookie", "/"],
    [null, "/"],
    ["%E0%A4%A", "/"],
  ])("%s → %s", (input, out) => expect(safeNext(input)).toBe(out));
});

describe("availability freshness", () => {
  const now = new Date("2026-10-05T04:00:00Z"); // 12:00 Manila
  const base = { availability: "available" as const, available_from: null, archived_at: null };

  it("recent confirmation is Available", () => {
    const v = availabilityView({ ...base, availability_confirmed_at: "2026-10-04T02:00:00Z" }, 7, now);
    expect(v).toMatchObject({ label: "Available", needsConfirmation: false, detail: "Confirmed yesterday" });
  });
  it("never-confirmed is Needs confirmation, not Available", () => {
    const v = availabilityView({ ...base, availability_confirmed_at: null }, 7, now);
    expect(v).toMatchObject({ label: "Needs confirmation", needsConfirmation: true, detail: "Never confirmed" });
  });
  it("stale confirmation needs confirmation", () => {
    const v = availabilityView({ ...base, availability_confirmed_at: "2026-09-20T02:00:00Z" }, 7, now);
    expect(v.label).toBe("Needs confirmation");
    expect(v.detail).toBe("Last confirmed 15 days ago");
  });
  it("explicit unavailable/inactive/archived are never available", () => {
    const c = "2026-10-05T01:00:00Z";
    expect(availabilityView({ ...base, availability: "unavailable", availability_confirmed_at: c }, 7, now).label).toBe("Unavailable");
    expect(availabilityView({ ...base, availability: "inactive", availability_confirmed_at: c }, 7, now).label).toBe("Inactive");
    expect(availabilityView({ ...base, archived_at: c, availability_confirmed_at: c }, 7, now).label).toBe("Archived");
  });
  it("uses Manila calendar days", () => {
    // 23:30 Manila on Oct 4 vs noon Manila Oct 5 → yesterday, even though < 24h apart.
    expect(daysAgoText("2026-10-04T15:30:00Z", now)).toBe("yesterday");
    expect(manilaDate(new Date("2026-10-04T16:30:00Z"))).toBe("2026-10-05");
  });
});

describe("browser key guard", () => {
  const jwt = (role: string) => `x.${btoa(JSON.stringify({ role })).replace(/=/g, "")}.y`;
  it("rejects secret and service-role keys", () => {
    expect(isPrivilegedKey("sb_secret_abc")).toBe(true);
    expect(isPrivilegedKey(jwt("service_role"))).toBe(true);
  });
  it("accepts publishable and anon keys", () => {
    expect(isPrivilegedKey("sb_publishable_abc")).toBe(false);
    expect(isPrivilegedKey(jwt("anon"))).toBe(false);
  });
});

describe("province-specific city suggestions", () => {
  it("offers Pangasinan cities and towns only for Pangasinan", () => {
    const towns = citiesForProvince("Pangasinan");
    expect(towns).toContain("San Fabian");
    expect(towns).not.toContain("Capas");
  });

  it("lists every province and all of its towns (KLICO's PSGC list)", () => {
    expect(PROVINCES).toHaveLength(84);
    expect(citiesForProvince("Tarlac")).toHaveLength(18);
    expect(findCity("San Fernando")).toBeNull(); // in seven provinces: choose one
    expect(findCity("san fernando city", "Pampanga")).toEqual({ city: "San Fernando City", province: "Pampanga" });
    expect(findCity("Capas")).toEqual({ city: "Capas", province: "Tarlac" });
  });
});
