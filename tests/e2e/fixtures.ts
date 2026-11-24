import { randomBytes, randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { backdateConfirmation, service } from "../db/helpers";

export type Role = "admin" | "contributor" | "viewer" | "owner" | "deployer";

/** Creates a throwaway local account (username sign-in) with a random password. */
export async function makeUser(role: Role, name = `E2E ${role}`) {
  const username = `e2e-${role}-${randomUUID().slice(0, 8)}`;
  const email = `${username}@accounts.kayelens.internal`;
  const password = randomBytes(18).toString("base64url");
  const { data, error } = await withRetry(() => service.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { display_name: name },
  }));
  if (error || !data.user) throw error ?? new Error("createUser failed");
  const res = await withRetry(() => service.from("profiles").update({ role, active: true }).eq("id", data.user.id));
  if (res.error) throw res.error;
  return { id: data.user.id, username, email, password, name };
}

/**
 * Test setup only: the local API gateway sometimes drops open connections when it reloads,
 * which shows up as "fetch failed". Try again a few times instead of failing the test.
 */
async function withRetry<T extends { error: unknown }>(run: () => PromiseLike<T>, tries = 4): Promise<T> {
  for (let i = 1; ; i++) {
    const result = await run();
    const message = String((result.error as { message?: string } | null)?.message ?? "");
    if (!/fetch failed|ECONNRESET|socket hang up/i.test(message) || i >= tries) return result;
    await new Promise((r) => setTimeout(r, 1500 * i));
  }
}

export async function signIn(page: Page, user: { username: string; password: string }, path = "/") {
  await page.goto(path);
  await expect(page).toHaveURL(/\/sign-in/);
  await page.getByLabel("Username").fill(user.username);
  await page.getByLabel("Password").fill(user.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  // The Refresh button is in the header at every width; Sign out sits in the phone drawer.
  await expect(page.getByRole("button", { name: /^Refresh/ })).toBeVisible();
}

/** Signs out from the sidebar, opening the drawer first on narrow screens. */
export async function signOut(page: Page) {
  const menu = page.getByRole("button", { name: "Open menu" });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in/);
}

export const uniqName = (s: string) => `${s} ${randomUUID().slice(0, 5)}`;

/** No horizontal page scroll at the current viewport. */
export async function expectNoSideScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

/** A worker with one primary skill, a phone number and availability confirmed now. */
export async function fixtureWorker(name: string, skill: string, city = "Capas", province = "Tarlac") {
  const { data: s } = await service.from("skills").select("id").eq("label", skill).single();
  const { data: w, error } = await service.from("workers")
    .insert({ full_name: name, phone: "0917 444 5555", city, province, willing_to_travel: true }).select("id").single();
  if (error) throw error;
  await service.from("worker_skills").insert({ worker_id: w!.id, skill_id: s!.id, is_primary: true });
  await backdateConfirmation(w!.id, new Date().toISOString());
  return w!.id as string;
}
