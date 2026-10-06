import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { makeUser, signIn, signOut } from "./fixtures";

test("Admin adds an account and later sets a new password; the person signs in with just the username", async ({ page }) => {
  const admin = await makeUser("admin");
  await signIn(page, admin, "/access");
  await page.getByRole("button", { name: "Add account" }).click();
  const dialog = page.getByRole("dialog", { name: "Add account" });

  const username = `maria-${randomUUID().slice(0, 6)}`;
  const password = `Pw-${randomUUID().slice(0, 12)}`;
  await dialog.getByLabel("Full name").fill("Maria Santos");
  // An email address isn't a username.
  await dialog.getByLabel("Username").fill("maria@gmail.com");
  await expect(dialog.getByRole("alert")).toContainText("not an email address");
  await dialog.getByLabel("Username").fill(username);
  await dialog.getByLabel("Role").selectOption("contributor");
  await dialog.getByLabel("Password", { exact: true }).fill(password);
  await dialog.getByLabel("Repeat password").fill(password);
  await dialog.getByRole("button", { name: "Add account" }).click();
  // The Edge Function can take several seconds on its first call after a cold start.
  await expect(page.getByRole("status").filter({ hasText: `Added Maria Santos as Contributor` })).toBeVisible({ timeout: 30_000 });
  await page.getByLabel("Name or username").fill(username);
  await expect(page.getByRole("row", { name: new RegExp(username) })).toContainText("Active");

  // Same username again is refused with a clear message.
  await page.getByRole("button", { name: "Add account" }).click();
  await dialog.getByLabel("Full name").fill("Another Maria");
  await dialog.getByLabel("Username").fill(username);
  await dialog.getByLabel("Password", { exact: true }).fill(password + "x");
  await dialog.getByLabel("Repeat password").fill(password + "x");
  await dialog.getByRole("button", { name: "Add account" }).click();
  await expect(dialog).toContainText(`The username ${username} is already taken.`, { timeout: 30_000 });
  await dialog.getByRole("button", { name: "Cancel" }).click();

  // She forgot it: the Admin sets a new one in the site.
  const newPassword = `New-${randomUUID().slice(0, 12)}`;
  await page.getByRole("button", { name: "Set password for Maria Santos" }).click();
  const reset = page.getByRole("dialog", { name: "Set a new password for Maria Santos" });
  await expect(reset).toContainText(`Username: ${username}`);
  await reset.getByLabel("New password", { exact: true }).fill(newPassword);
  await reset.getByLabel("Repeat new password").fill(newPassword);
  await reset.getByRole("button", { name: "Set password" }).click();
  await expect(page.getByRole("status").filter({ hasText: "New password set for Maria Santos." })).toBeVisible({ timeout: 30_000 });

  await signOut(page);
  await signIn(page, { username, password: newPassword });
  await expect(page.getByRole("link", { name: /Your profile: Maria Santos, Contributor/ })).toBeVisible();
});
