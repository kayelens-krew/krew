import { describe, expect, it } from "vitest";
import { accountLabel, usernameError, usernameToAuthEmail } from "@/lib/accounts";
import { cleanEnv } from "@/lib/supabase";

describe("username sign-in", () => {
  it("maps a username to its internal address", () => {
    expect(usernameError("  Admin ")).toBeNull();
    expect(usernameToAuthEmail("  Admin ")).toBe("admin@accounts.kayelens.internal");
    expect(usernameToAuthEmail("maria.santos")).toBe("maria.santos@accounts.kayelens.internal");
  });
  it("refuses email addresses and odd characters", () => {
    expect(usernameError("admin@accounts.kayelens.internal")).toMatch(/not an email/);
    expect(usernameError("someone@gmail.com")).toMatch(/not an email/);
    expect(usernameError("maria santos")).toMatch(/only letters/);
    expect(usernameError("")).toMatch(/Enter your username/);
  });
  it("shows accounts by username", () => {
    expect(accountLabel("admin@accounts.kayelens.internal")).toBe("admin");
  });
});

describe("environment values", () => {
  it("drops byte-order marks and whitespace added by shells", () => {
    const bom = String.fromCharCode(0xfeff);
    expect(cleanEnv(bom + "sb_publishable_abc" + String.fromCharCode(13, 10))).toBe("sb_publishable_abc");
    expect(cleanEnv("  https://x.supabase.co ")).toBe("https://x.supabase.co");
    expect(cleanEnv("")).toBeUndefined();
    expect(cleanEnv(undefined)).toBeUndefined();
  });
});
