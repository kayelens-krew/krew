import { describe, expect, it } from "vitest";
import { ACCOUNT_VIEWS, SKILL_VIEWS, accessTags, matchesSearch } from "@/lib/settingsViews";
import type { Role } from "@/lib/roles";

const account = (role: Role, active = true, can_contribute = false) => ({ role, active, can_contribute });
const view = <T,>(views: { id: string; test: (x: T) => boolean }[], id: string) => views.find((v) => v.id === id)!;

describe("matchesSearch (Settings lists)", () => {
  it("matches any field, ignoring case, and everything when the term is empty", () => {
    expect(matchesSearch("", "Ana")).toBe(true);
    expect(matchesSearch("ana", "Maria", null, "ANA@gmail.com")).toBe(true);
    expect(matchesSearch("jose", "Maria", undefined)).toBe(false);
  });
});

describe("User access views", () => {
  it("lists each role under People", () => {
    expect(view(ACCOUNT_VIEWS, "deployer").test(account("deployer"))).toBe(true);
    expect(view(ACCOUNT_VIEWS, "deployer").test(account("owner"))).toBe(false);
    expect(view(ACCOUNT_VIEWS, "all").test(account("viewer", false))).toBe(true);
  });

  it("Can edit workers follows the role, or the switch for owners and Deployers", () => {
    const edits = view(ACCOUNT_VIEWS, "edit-workers").test;
    expect(edits(account("admin"))).toBe(true);
    expect(edits(account("contributor"))).toBe(true);
    expect(edits(account("deployer"))).toBe(false);
    expect(edits(account("deployer", true, true))).toBe(true);
    // The switch means nothing for a Viewer.
    expect(edits(account("viewer", true, true))).toBe(false);
  });

  it("No access holds accounts waiting or suspended", () => {
    expect(view(ACCOUNT_VIEWS, "no-access").test(account("viewer", false))).toBe(true);
    expect(view(ACCOUNT_VIEWS, "no-access").test(account("viewer"))).toBe(false);
  });

  it("tags only what an account has beyond its role", () => {
    expect(accessTags(account("owner", true, true))).toEqual(["Can also edit workers"]);
    expect(accessTags(account("contributor", true, true))).toEqual([]);
    expect(accessTags(account("owner"))).toEqual([]);
  });
});

describe("Skills views", () => {
  it("No parser words holds skills in use with no words; Turned off holds the rest", () => {
    const noWords = view(SKILL_VIEWS, "no-words").test;
    expect(noWords({ active: true, aliases: [] })).toBe(true);
    expect(noWords({ active: true, aliases: ["welder"] })).toBe(false);
    expect(noWords({ active: false, aliases: [] })).toBe(false);
    expect(view(SKILL_VIEWS, "off").test({ active: false, aliases: [] })).toBe(true);
  });
});
