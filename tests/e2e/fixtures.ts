import { randomBytes, randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { service } from "../db/helpers";

export type Role = "admin" | "contributor" | "viewer";

/** Creates a throwaway local account with a random password. */
export async function makeUser(role: Role, name = `E2E ${role}`) {
  const email = `e2e-${role}-${randomUUID().slice(0, 8)}@example.com`;
  const password = randomBytes(18).toString("base64url");
  const { data, error } = await service.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { display_name: name },
  });
  if (error || !data.user) throw error ?? new Error("createUser failed");
  const res = await service.from("profiles").update({ role, active: true }).eq("id", data.user.id);
  if (res.error) throw res.error;
  return { id: data.user.id, email, password, name };
}

export async function signIn(page: Page, user: { email: string; password: string }, path = "/") {
  await page.goto(path);
  await expect(page).toHaveURL(/\/sign-in/);
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill(user.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
}

export const uniqName = (s: string) => `${s} ${randomUUID().slice(0, 5)}`;

/** No horizontal page scroll at the current viewport. */
export async function expectNoSideScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}
