import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { makeUser, signIn, signOut, uniqName } from "./fixtures";

// Needs the local functions server with SMTP pointed at Mailpit (README → Email invites).
const MAILPIT = "http://127.0.0.1:55324";

async function resetLink(to: string) {
  for (let i = 0; i < 60; i++) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
    const { messages } = (await res.json()) as { messages: { ID: string }[] };
    if (messages[0]) {
      const { Text } = (await (await fetch(`${MAILPIT}/api/v1/message/${messages[0].ID}`)).json()) as { Text: string };
      const m = Text.match(/\/reset-password\?token=[A-Za-z0-9_-]+/);
      if (m) return m[0];
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No reset email for ${to}`);
}

test("an Admin adds an email; the person resets a forgotten password from the sign-in page", async ({ page }) => {
  test.setTimeout(120_000);
  const admin = await makeUser("admin");
  const person = await makeUser("viewer", uniqName("Pia Forgetful"));
  const email = `pia-${randomUUID().slice(0, 6)}@gmail.com`;

  await signIn(page, admin, "/settings/access");
  await page.getByLabel("Search names, usernames, emails").fill(person.username);
  await page.getByRole("button", { name: `Edit ${person.name}` }).click();
  const dialog = page.getByRole("dialog", { name: `Edit ${person.name}` });
  await dialog.getByLabel("Email").fill(email);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status").filter({ hasText: `${person.name} can now reset a forgotten password with an email to ${email}.` })).toBeVisible();
  await expect(page.getByRole("row", { name: new RegExp(person.username) })).toContainText(email);
  await signOut(page);

  await page.getByRole("link", { name: "Forgot your password?" }).click();
  await page.getByLabel("Username or email").fill(person.username);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText("If that account has an email address, a link to choose a new password is on its way.")).toBeVisible({ timeout: 30_000 });

  await page.goto(await resetLink(email));
  await expect(page.getByText(`Choose a new password for ${person.username}.`)).toBeVisible({ timeout: 30_000 });
  const newPassword = `New-${randomUUID().slice(0, 12)}`;
  await page.getByLabel("New password", { exact: true }).fill(newPassword);
  await page.getByLabel("Repeat new password").fill(newPassword);
  await page.getByRole("button", { name: "Set new password" }).click();
  await expect(page.getByRole("link", { name: `Your profile: ${person.name}, Viewer` })).toBeVisible({ timeout: 30_000 });

  await signOut(page);
  await signIn(page, { username: person.username, password: newPassword });
});
