import { beforeAll, describe, expect, it } from "vitest";
import { createUser, saveWorker, skillId, uniq, type TestUser } from "./helpers";

let contributor: TestUser;
let viewer: TestUser;
let surveyor: string;
const tag = uniq("Wf");
const ids: Record<string, string> = {};

async function worker(key: string, w: Record<string, unknown>, areas: { province: string; city?: string }[] = []) {
  const { data, error } = await saveWorker(contributor.client, { full_name: `${tag} ${key}`, ...w }, [surveyor], { areas });
  if (error) throw error;
  ids[key] = data as string;
}

/** Names (without the run tag) of this run's workers matching the directory query. */
async function names(build: (q: ReturnType<typeof base>) => ReturnType<typeof base>) {
  const { data, error } = await build(base());
  if (error) throw error;
  return (data as { full_name: string }[]).map((r) => r.full_name.replace(`${tag} `, "")).sort();
}
const base = () => viewer.client.from("worker_directory").select("full_name").like("full_name", `${tag} %`);

beforeAll(async () => {
  [contributor, viewer] = await Promise.all([createUser("contributor"), createUser("viewer")]);
  surveyor = await skillId("Surveyor");
  await worker("rich", {
    phone: "0917 123 4567", province: "Pangasinan", city: "Dagupan", experience_years: 8,
    daily_rate: 900, has_own_tools: true, languages: [" Ilocano ", "Tagalog", "Tagalog", ""],
    certifications: [{ name: "TESDA NC II Surveying", expires_on: "2099-01-01" }, { name: "  ", expires_on: null }],
    emergency_contact_name: "Ana (sister)", emergency_contact_phone: "0918 000 0000",
  });
  await worker("expired", {
    province: "Tarlac", daily_rate: 1500, available_from: "2099-06-01",
    certifications: [{ name: "TESDA NC II Surveying", expires_on: "2000-01-01" }],
  }, [{ province: "Pangasinan" }]);
  await worker("plain", { email: "plain@example.com", province: "Bulacan" });
});

describe("worker profile fields", () => {
  it("saves and cleans the new fields", async () => {
    const { data, error } = await viewer.client.from("worker_directory").select("*").eq("id", ids.rich).single();
    expect(error).toBeNull();
    expect(data).toMatchObject({
      daily_rate: 900, has_own_tools: true, languages: expect.arrayContaining(["Ilocano", "Tagalog"]),
      certifications: [{ name: "TESDA NC II Surveying", expires_on: "2099-01-01" }],
      emergency_contact_name: "Ana (sister)", has_contact: true, is_assigned: false,
    });
    expect(data.languages).toHaveLength(2);
  });

  it("rejects an over-long certification name", async () => {
    const { error } = await saveWorker(contributor.client,
      { full_name: uniq("Bad cert"), certifications: [{ name: "x".repeat(121) }] }, [surveyor]);
    expect(error?.message).toMatch(/at most 120/);
  });
});

describe("directory filters", () => {
  it("matches preferred work areas only when asked", async () => {
    expect(await names((q) => q.eq("province_norm", "pangasinan"))).toEqual(["rich"]);
    expect(await names((q) => q.or('province_norm.eq."pangasinan",area_provinces.cs.{"pangasinan"}'))).toEqual(["expired", "rich"]);
  });

  it("filters by rate, tools, language, contact and experience", async () => {
    expect(await names((q) => q.lte("daily_rate", 1000))).toEqual(["rich"]);
    expect(await names((q) => q.eq("has_own_tools", true))).toEqual(["rich"]);
    expect(await names((q) => q.contains("languages", ["Ilocano"]))).toEqual(["rich"]);
    expect(await names((q) => q.eq("has_contact", true))).toEqual(["plain", "rich"]);
    expect(await names((q) => q.gte("experience_years", 5))).toEqual(["rich"]);
  });

  it("only counts certifications that haven't expired", async () => {
    expect(await names((q) => q.ilike("valid_certifications", "%nc ii%"))).toEqual(["rich"]);
  });

  it("treats no available-from date as available now", async () => {
    expect(await names((q) => q.lte("ready_date", "2030-01-01"))).toEqual(["plain", "rich"]);
  });
});
