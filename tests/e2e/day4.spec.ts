import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { anonClient, service } from "../db/helpers";
import { expectNoSideScroll, makeUser, signIn, uniqName, signOut } from "./fixtures";

test("notifications: badge, list, deep link and mark all read", async ({ page }) => {
  const viewer = await makeUser("viewer");
  const admin = await makeUser("admin", "Olive Admin");
  // The Admin acts through the real API with their own session.
  const client = anonClient();
  await client.auth.signInWithPassword({ email: admin.email, password: admin.password });
  const { data: p } = await client.from("projects").insert({ name: uniqName("Bell Site"), status: "active" }).select("id, name").single();
  // A second unread item, so Mark all read still has something to do after opening the first.
  await client.from("projects").insert({ name: uniqName("Bell Site"), status: "active" });

  await signIn(page, viewer);
  const bell = page.getByRole("button", { name: /Notifications, \d+ unread/ });
  await expect(bell).toBeVisible();
  await bell.click();
  const pop = page.getByRole("dialog", { name: "Notifications" });
  const item = pop.getByRole("button", { name: new RegExp(`Created project ${p!.name}`) });
  await expect(item).toContainText("Olive Admin");
  await item.click();
  await expect(page).toHaveURL(new RegExp(`/projects/${p!.id}$`));
  await page.getByRole("button", { name: /Notifications/ }).click();
  await page.getByRole("button", { name: "Mark all read" }).click();
  await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeVisible();
});

test("User access: give access, change role, suspend; never your own account", async ({ page }) => {
  const admin = await makeUser("admin", "Access Admin");
  const pending = await makeUser("viewer", uniqName("Pending Person"));
  await service.from("profiles").update({ active: false }).eq("id", pending.id);

  await signIn(page, admin, "/settings/access");
  await page.getByRole("row", { name: /Access Admin \(you\)/ }).getByRole("button", { name: /^Edit/ }).click();
  const own = page.getByRole("dialog");
  await expect(own.getByLabel("Role")).toBeDisabled();
  await expect(own.getByLabel("Access")).toBeDisabled();
  await expect(own.getByRole("button", { name: "Set password" })).toHaveCount(0);
  await own.getByRole("button", { name: "Go back" }).click();
  // All accounts shows those with access unless the status filter says otherwise.
  await page.getByLabel("Status filter").selectOption("all");
  await page.getByLabel("Search names, usernames, emails").fill(pending.username);
  const row = page.getByRole("row", { name: new RegExp(pending.name) });
  await expect(row).toContainText("No access");
  const edit = page.getByRole("dialog", { name: `Edit ${pending.name}` });
  await row.getByRole("button", { name: `Edit ${pending.name}` }).click();
  await edit.getByLabel("Role").selectOption("contributor");
  await edit.getByLabel("Access").selectOption("active");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status").filter({ hasText: "is now Contributor" })).toBeVisible();
  await expect(row).toContainText("Active");
  await row.getByRole("button", { name: `Edit ${pending.name}` }).click();
  await edit.getByLabel("Access").selectOption("off");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(row).toContainText("No access");

  // The suspended person sees the pending-access screen after signing in.
  await signOut(page);
  await expect(page).toHaveURL(/\/sign-in/);
  await page.getByLabel("Username").fill(pending.username);
  await page.getByLabel("Password").fill(pending.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("You don’t have access yet")).toBeVisible();
});

test("View as changes what the Admin sees, not who they are", async ({ page }) => {
  const admin = await makeUser("admin");
  await signIn(page, admin, "/profile");
  await page.getByLabel("Show screens as").selectOption("viewer");
  await page.goto("/");
  await expect(page.getByText("Viewing as Viewer — actions are attributed to you.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Settings", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Update availability/ })).toHaveCount(0);
  await page.goto("/workers");
  await expect(page.getByRole("link", { name: "Add worker" })).toHaveCount(0);
  await page.goto("/settings/access");
  await expect(page.getByText("You don’t have permission to open this page")).toBeVisible();
  await page.getByRole("button", { name: "Return to Admin" }).click();
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
});

test("reports for everyone; CSV export for Admins only, formula-safe", async ({ page }) => {
  const viewer = await makeUser("viewer");
  await signIn(page, viewer, "/reports");
  await expect(page.getByRole("region", { name: "Workforce" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Skills" })).toContainText("Welder");
  await expect(page.getByRole("button", { name: "Export CSV" })).toHaveCount(0);
  await page.setViewportSize({ width: 375, height: 800 });
  await expectNoSideScroll(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({ path: "test-screens/day4-reports-desktop.png", fullPage: true });

  const evil = `=HYPERLINK("http://example.com") ${uniqName("x")}`;
  await service.from("workers").insert({ full_name: evil });
  const admin = await makeUser("admin");
  await signOut(page);
  await signIn(page, admin, "/reports");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export CSV" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^kayelens-workers-\d{4}-\d{2}-\d{2}\.csv$/);
  const csv = readFileSync(await download.path(), "utf8");
  expect(csv.startsWith('﻿"Name","Phone"')).toBe(true);
  expect(csv).toContain(`"'=HYPERLINK(""http://example.com"")`);
  await expect(page.getByText(/Exported \d+ workers/)).toBeVisible();
});

test("printing a worker profile hides the app shell and controls", async ({ page }) => {
  const viewer = await makeUser("viewer");
  await signIn(page, viewer, "/workers?open=00000000-0000-4000-8000-000000000001");
  await expect(page.getByRole("heading", { name: "Sample Andres Bautista" })).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".k-topbar")).toBeHidden();
  await expect(page.locator(".k-footer")).toBeHidden();
  await expect(page.getByRole("button", { name: "Print profile" })).toBeHidden();
  // Paper gets exact dates; "3m ago" would be meaningless later.
  const history = page.getByRole("region", { name: "History", exact: true });
  await expect(history.getByText(/^[A-Z][a-z]{2} \d{1,2}, \d{4}/).first()).toBeVisible();
  await expect(history.getByText(/ ago$|^just now$/).first()).toBeHidden();
  await expect(page.getByRole("heading", { name: "Sample Andres Bautista" })).toBeVisible();
  await page.pdf({ path: "test-screens/day4-profile-a4.pdf", format: "A4" });
});

test("a failed refresh keeps the data on screen and says so inline", async ({ page }) => {
  const viewer = await makeUser("viewer");
  await signIn(page, viewer, "/workers?q=Sample");
  const row = page.getByRole("row", { name: /Sample Andres Bautista/ });
  await expect(row).toBeVisible();
  // Cut the network to the database API, then press Refresh.
  await page.route("**/rest/v1/**", (r) => r.abort());
  await page.getByRole("button", { name: /^Refresh/ }).click();
  // supabase-js retries failed reads 3 times (1 s, 2 s, 4 s) before reporting the error.
  await expect(page.getByText(/Couldn’t refresh the list\. Showing older data\./)).toBeVisible({ timeout: 20_000 });
  await expect(row).toBeVisible();
  await page.unroute("**/rest/v1/**");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText(/Couldn’t refresh the list/)).toHaveCount(0);
  await expect(row).toBeVisible();
});

test("own profile: change display name and password", async ({ page }) => {
  const user = await makeUser("contributor");
  await signIn(page, user, "/profile");
  const name = uniqName("Renamed");
  await page.getByLabel("Display name").fill(name);
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Your name was updated." })).toBeVisible();
  const newPw = `New-${Math.random().toString(36).slice(2)}-pw`;
  await page.getByLabel("New password", { exact: true }).fill(newPw);
  await page.getByLabel("Repeat new password").fill(newPw + "x");
  await expect(page.getByText("The passwords don’t match.")).toBeVisible();
  await page.getByLabel("Repeat new password").fill(newPw);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Your password was changed." })).toBeVisible();
  await signOut(page);
  await signIn(page, { username: user.username, password: newPw });
  await expect(page.getByRole("link", { name: new RegExp(`Your profile: ${name}`) })).toBeVisible();
});
