import { describe, expect, it } from "vitest";
import { accountLabel, toSignInEmail } from "@/lib/accounts";
import { cleanEnv } from "@/lib/supabase";

describe("internal account addresses", () => {
  it("turns a username into the internal address", () => {
    expect(toSignInEmail("  Admin ")).toBe("admin@accounts.kayelens.internal");
    expect(toSignInEmail("maria.santos")).toBe("maria.santos@accounts.kayelens.internal");
  });
  it("uses a full email address as typed (lowercased)", () => {
    expect(toSignInEmail("Viewer@Kayelens.test")).toBe("viewer@kayelens.test");
  });
  it("shows internal accounts by username", () => {
    expect(accountLabel("admin@accounts.kayelens.internal")).toBe("admin");
    expect(accountLabel("someone@example.com")).toBe("someone@example.com");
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
