import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { makeUser, signIn, signOut } from "./fixtures";

// Needs `supabase functions serve --env-file supabase/functions/.env` with SMTP pointed
// at the local Mailpit (README → Email invites).
const MAILPIT = "http://127.0.0.1:55324";

async function inviteLink(to: string) {
  for (let i = 0; i < 60; i++) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
    const { messages } = (await res.json()) as { messages: { ID: string }[] };
    if (messages[0]) {
      const { Text } = (await (await fetch(`${MAILPIT}/api/v1/message/${messages[0].ID}`)).json()) as { Text: string };
      const link = Text.match(/http:\/\/localhost:5173\/join\?token=[A-Za-z0-9_-]+/)?.[0];
      if (link) return link;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No invite email for ${to}`);
}

test("Admin invites by email; the person sets up their own account; Admin can still set a new password", async ({ page }) => {
  const admin = await makeUser("admin", "Ana Admin");
  await signIn(page, admin, "/settings/access");
  const email = `maria-${randomUUID().slice(0, 6)}@gmail.com`;
  const cancelled = `jose-${randomUUID().slice(0, 6)}@gmail.com`;

  await page.getByRole("button", { name: "Invite people" }).click();
  const dialog = page.getByRole("dialog", { name: "Invite people" });
  await dialog.getByLabel("Email addresses").fill(`${email}\nnot-an-email`);
  await expect(dialog.getByRole("alert")).toContainText("not-an-email isn’t an email address");
  await dialog.getByLabel("Email addresses").fill(`${email}, ${cancelled}`);
  await dialog.getByLabel("Role").selectOption("deployer");
  await dialog.getByLabel("Can also edit workers").check();
  await dialog.getByRole("button", { name: "Send 2 invites" }).click();
  // The Edge Function can take several seconds on its first call after a cold start.
  await expect(page.getByRole("status").filter({ hasText: `Sent 2 invites: ${email}, ${cancelled}.` })).toBeVisible({ timeout: 30_000 });

  // Sending opens Pending invites.
  const waiting = page.getByRole("region", { name: "User access" });
  await expect(waiting.getByRole("heading", { name: "Pending invites" })).toBeVisible();
  await expect(waiting.getByRole("row", { name: new RegExp(email) })).toContainText("Deployer");
  await expect(waiting.getByRole("row", { name: new RegExp(email) })).toContainText("Can also edit workers");

  // Cancel one; its link stops working.
  const cancelledLink = await inviteLink(cancelled);
  await waiting.getByRole("button", { name: `Cancel invite to ${cancelled}` }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel invite" }).click();
  await expect(page.getByRole("status").filter({ hasText: `Cancelled the invite to ${cancelled}.` })).toBeVisible({ timeout: 30_000 });
  await expect(waiting.getByRole("row", { name: new RegExp(cancelled) })).toHaveCount(0);

  await signOut(page);
  await page.goto(cancelledLink.replace("http://localhost:5173", ""));
  await expect(page.getByText("This invite link has expired or was already used.")).toBeVisible({ timeout: 30_000 });

  // Maria opens her email's link and chooses her own username and password.
  const link = await inviteLink(email);
  await page.goto(link.replace("http://localhost:5173", ""));
  await expect(page.getByText(`Ana Admin invited ${email} to join as Deployer.`)).toBeVisible({ timeout: 30_000 });
  const username = `maria-${randomUUID().slice(0, 6)}`;
  const password = `Pw-${randomUUID().slice(0, 12)}`;
  await page.getByLabel("Full name").fill("Maria Santos");
  await page.getByLabel("Username").fill(email);
  await expect(page.getByRole("alert")).toContainText("not an email address");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Repeat password").fill(password);
  await page.getByRole("button", { name: "Set up my account" }).click();
  await expect(page.getByRole("link", { name: /Your profile: Maria Santos, Deployer/ })).toBeVisible({ timeout: 30_000 });

  // The link worked once.
  await signOut(page);
  await page.goto(link.replace("http://localhost:5173", ""));
  await expect(page.getByText("This invite link has expired or was already used.")).toBeVisible({ timeout: 30_000 });

  // The Admin sees her account (with her email) and can still set a new password.
  await signIn(page, admin, "/settings/access");
  await page.getByLabel("Search names, usernames, emails").fill(username);
  const row = page.getByRole("row", { name: new RegExp(username) });
  await expect(row).toContainText("Active");
  await expect(row).toContainText(email);
  const newPassword = `New-${randomUUID().slice(0, 12)}`;
  await row.getByRole("button", { name: "Edit Maria Santos" }).click();
  await page.getByRole("dialog", { name: "Edit Maria Santos" }).getByRole("button", { name: "Set password" }).click();
  const reset = page.getByRole("dialog", { name: "Set a new password for Maria Santos" });
  await expect(reset).toContainText(`Username: ${username}`);
  await reset.getByLabel("New password", { exact: true }).fill(newPassword);
  await reset.getByLabel("Repeat new password").fill(newPassword);
  await reset.getByRole("button", { name: "Set password" }).click();
  await expect(page.getByRole("status").filter({ hasText: "New password set for Maria Santos." })).toBeVisible({ timeout: 30_000 });

  await signOut(page);
  await signIn(page, { username, password: newPassword });
  await expect(page.getByRole("link", { name: /Your profile: Maria Santos, Deployer/ })).toBeVisible();
});
