/**
 * Apply links (migration 0022): staff post a link; workers apply without an account.
 * Anonymous calls use the public (anon) client, exactly as the /apply page does.
 */
import { randomInt } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { anonClient, createUser, expectDenied, service, skillId, uniq, type TestUser } from "./helpers";

let admin: TestUser;
let deployer: TestUser;
let otherDeployer: TestUser;
let viewer: TestUser;
let scaffolder: string;
let mason: string;
const anon = anonClient();

/** A unique mobile number, so the once-a-day limit never trips between tests. */
const phone = () => `09${String(randomInt(100000000, 999999999))}`;

async function project(withDeployer = true) {
  const { data, error } = await admin.client.from("projects")
    .insert({ name: uniq("Apply Site"), site_province: "Tarlac", site_city: "Capas", status: "active" }).select("id").single();
  if (error) throw error;
  if (withDeployer) await admin.client.from("project_deployers").insert({ project_id: data.id, user_id: deployer.id });
  return data.id as string;
}

async function link(u: TestUser, projectId: string | null = null) {
  const { data, error } = await u.client.from("apply_links").insert({ label: uniq("Facebook post"), project_id: projectId })
    .select("id, token").single();
  if (error) throw error;
  return data as { id: string; token: string };
}

const send = (token: string, extra: Record<string, unknown> = {}) =>
  anon.rpc("submit_application", { p_token: token, p: { full_name: uniq("Applicant"), phone: phone(), skill_ids: [mason], ...extra } });

beforeAll(async () => {
  [admin, deployer, otherDeployer, viewer] = await Promise.all([
    createUser("admin"), createUser("deployer"), createUser("deployer"), createUser("viewer"),
  ]);
  scaffolder = await skillId("Scaffolder");
  mason = await skillId("Mason");
});

describe("apply links", () => {
  it("Admin makes general or project links; a Deployer only for their own projects; Viewers none", async () => {
    const mine = await project();
    const theirs = await project(false);
    expect((await admin.client.from("apply_links").insert({ label: "General" })).error).toBeNull();
    expect((await deployer.client.from("apply_links").insert({ label: "Mine", project_id: mine })).error).toBeNull();
    expectDenied(await deployer.client.from("apply_links").insert({ label: "General" }));
    expectDenied(await deployer.client.from("apply_links").insert({ label: "Theirs", project_id: theirs }));
    expectDenied(await otherDeployer.client.from("apply_links").insert({ label: "Not mine", project_id: mine }));
    expectDenied(await viewer.client.from("apply_links").insert({ label: "Nope" }));
    expectDenied(await anon.from("apply_links").select("token"));
  });

  it("anyone with the link sees the form's choices; the project's still-needed skills are marked", async () => {
    const p = await project();
    await admin.client.from("project_requirements").insert({ project_id: p, skill_id: scaffolder, headcount: 2 });
    const l = await link(deployer, p);
    const { data, error } = await anon.rpc("apply_link_info", { p_token: l.token });
    expect(error).toBeNull();
    expect(data.project).toMatchObject({ city: "Capas", province: "Tarlac" });
    expect(data.needed).toEqual([scaffolder]);
    expect(data.skills.some((s: { id: string }) => s.id === mason)).toBe(true);
    expectDenied(await anon.rpc("apply_link_info", { p_token: "not-a-real-token" }));
  });

  it("a worker applies without an account: one New application, linked to the link and project, Admins told", async () => {
    const p = await project();
    const l = await link(admin, p);
    const name = uniq("Pedro Penduko");
    const { data, error } = await send(l.token, { full_name: name, province: "Tarlac", city: "Capas", experience_years: "4", willing_to_travel: true });
    expect(error).toBeNull();
    expect(data).toEqual({ ok: true });
    const { data: apps } = await service.from("applications").select("status, apply_link_id, project_id, created_by, city, experience_years, willing_to_travel").eq("full_name", name);
    expect(apps).toEqual([{ status: "new", apply_link_id: l.id, project_id: p, created_by: null, city: "Capas", experience_years: 4, willing_to_travel: true }]);
    const { data: events } = await service.from("events").select("id, summary, actor_id").eq("action", "application.created").like("summary", `%${name}%`);
    expect(events![0].summary).toContain(" via ");
    expect(events![0].actor_id).toBeNull();
    const { data: notes } = await service.from("notifications").select("recipient_id").eq("event_id", events![0].id);
    expect(notes!.map((n) => n.recipient_id)).toContain(admin.id);
  });

  it("checks every answer and never lets the form decide an application", async () => {
    const l = await link(admin);
    expect(expectDenied(await send(l.token, { full_name: "" })).message).toMatch(/full name/);
    expect(expectDenied(await send(l.token, { phone: "123" })).message).toMatch(/mobile number/);
    expect(expectDenied(await send(l.token, { skill_ids: [] })).message).toMatch(/at least one skill/);
    expect(expectDenied(await send(l.token, { skill_ids: ["not-a-uuid"] })).message).toMatch(/skills/);
    expect(expectDenied(await send(l.token, { email: "nope" })).message).toMatch(/email/);
    expect(expectDenied(await send(l.token, { experience_years: "200" })).message).toMatch(/experience/);
    // Extra fields are ignored: it is always a plain New application.
    const name = uniq("Sneaky");
    expect((await send(l.token, { full_name: name, status: "approved", worker_id: "x" })).error).toBeNull();
    const { data } = await service.from("applications").select("status, worker_id").eq("full_name", name).single();
    expect(data).toEqual({ status: "new", worker_id: null });
    // Anonymous callers still can't touch the table directly.
    expectDenied(await anon.from("applications").insert({ full_name: "Direct" }));
    expectDenied(await anon.from("applications").select("id"));
  });

  it("one application per phone a day; a bot's hidden field saves nothing", async () => {
    const l = await link(admin);
    const num = phone();
    const first = uniq("Once");
    expect((await send(l.token, { full_name: first, phone: num })).data).toEqual({ ok: true });
    const again = await send(l.token, { full_name: uniq("Twice"), phone: num.replace(/^0/, "+63 ") .replace(/(\d{3})(\d{3})/, "$1 $2") });
    expect(again.data).toEqual({ ok: true, already: true });
    const bot = uniq("Bot");
    expect((await send(l.token, { full_name: bot, website: "http://spam.example" })).data).toEqual({ ok: true });
    const { count } = await service.from("applications").select("id", { count: "exact", head: true }).eq("full_name", bot);
    expect(count).toBe(0);
  });

  it("a link that's turned off, or whose project is completed, stops working", async () => {
    const p = await project();
    const l = await link(deployer, p);
    expect((await deployer.client.from("apply_links").update({ active: false }).eq("id", l.id)).error).toBeNull();
    expect(expectDenied(await send(l.token)).message).toMatch(/closed/);
    await deployer.client.from("apply_links").update({ active: true }).eq("id", l.id);
    expect((await send(l.token)).error).toBeNull();
    await admin.client.from("projects").update({ status: "completed" }).eq("id", p);
    expectDenied(await send(l.token));
    expectDenied(await anon.rpc("apply_link_info", { p_token: l.token }));
    // The token and project can't be changed after the link is made.
    const { data: before } = await service.from("apply_links").select("token").eq("id", l.id).single();
    await admin.client.from("apply_links").update({ label: "Renamed" }).eq("id", l.id);
    const { data: after } = await service.from("apply_links").select("token, label").eq("id", l.id).single();
    expect(after).toEqual({ token: before!.token, label: "Renamed" });
  });
});

describe("years per skill (0023)", () => {
  it("the form saves years for each skill; the longest is the overall; approving copies them to the worker", async () => {
    const l = await link(admin);
    const name = uniq("Years Person");
    expect((await send(l.token, { full_name: name, skill_ids: [mason, scaffolder], skill_years: { [mason]: "6", [scaffolder]: "2.5" } })).error).toBeNull();
    const { data: app } = await service.from("applications").select("id, skill_years, experience_years").eq("full_name", name).single();
    expect(app!.skill_years).toEqual({ [mason]: 6, [scaffolder]: 2.5 });
    expect(app!.experience_years).toBe(6);
    const { data: ok, error } = await admin.client.rpc("approve_application", { p_application_id: app!.id, p_note: null });
    expect(error).toBeNull();
    const { data: w } = await admin.client.from("worker_directory").select("skills").eq("id", ok.worker_id).single();
    const years = Object.fromEntries((w!.skills as { id: string; years: number | null }[]).map((s) => [s.id, s.years]));
    expect(years).toEqual({ [mason]: 6, [scaffolder]: 2.5 });
  });

  it("refuses years out of range or not a number", async () => {
    const l = await link(admin);
    expect(expectDenied(await send(l.token, { skill_years: { [mason]: "99" } })).message).toMatch(/0 to 70/);
    expect(expectDenied(await send(l.token, { skill_years: { [mason]: "lots" } })).message).toMatch(/0 to 70/);
  });

  it("save_worker keeps years per skill, and leaves them alone when a caller doesn't send any", async () => {
    const { data: id, error } = await admin.client.rpc("save_worker", {
      p_worker: { full_name: uniq("Saved Years"), skill_years: { [mason]: "4" } },
      p_skill_ids: [mason, scaffolder], p_primary_skill_id: mason, p_work_areas: [], p_worker_id: null, p_expected_updated_at: null, p_source: null,
    });
    expect(error).toBeNull();
    const read = async () => {
      const { data } = await service.from("worker_skills").select("skill_id, years").eq("worker_id", id);
      return Object.fromEntries(data!.map((r) => [r.skill_id, r.years]));
    };
    expect(await read()).toEqual({ [mason]: 4, [scaffolder]: null });
    const { data: cur } = await service.from("workers").select("full_name, updated_at").eq("id", id).single();
    await admin.client.rpc("save_worker", {
      p_worker: { full_name: cur!.full_name }, p_skill_ids: [mason, scaffolder], p_primary_skill_id: mason, p_work_areas: [],
      p_worker_id: id, p_expected_updated_at: cur!.updated_at, p_source: null,
    });
    expect(await read()).toEqual({ [mason]: 4, [scaffolder]: null });
    expectDenied(await admin.client.rpc("save_worker", {
      p_worker: { full_name: cur!.full_name, skill_years: { [mason]: "80" } }, p_skill_ids: [mason], p_primary_skill_id: mason, p_work_areas: [],
      p_worker_id: id, p_expected_updated_at: null, p_source: null,
    }));
  });
});
