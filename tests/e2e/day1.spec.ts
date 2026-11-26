import { expect, test } from "@playwright/test";
import { expectNoSideScroll, makeUser, signIn, uniqName } from "./fixtures";

test("signed-out users are sent to sign-in and returned to where they were going", async ({ page }) => {
  const user = await makeUser("viewer");
  await page.goto("/workers?status=available");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fworkers%3Fstatus%3Davailable/);
  await page.getByLabel("Username").fill(user.username);
  // Email addresses are refused before anything is sent.
  await page.getByLabel("Username").fill(user.email);
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toContainText("Sign in with your username, not an email address.");
  await page.getByLabel("Username").fill(user.username);
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toContainText("don’t match");
  await page.getByLabel("Password").fill(user.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/workers\?status=available$/);
});

test("a malicious next parameter never leaves the app", async ({ page }) => {
  const user = await makeUser("viewer");
  await page.goto("/sign-in?next=%2F%5Cevil.example");
  await page.getByLabel("Username").fill(user.username);
  await page.getByLabel("Password").fill(user.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("http://localhost:5173/");
});

test("Contributor adds a worker, it persists after reload, and the directory loads right after Home", async ({ page }) => {
  const user = await makeUser("contributor");
  await signIn(page, user);
  await expect(page.getByText("Contributor", { exact: true }).first()).toBeVisible();
  // Compact menu: Find workers and Update availability are tabs on Workers, not menu entries.
  const menu = page.getByRole("complementary", { name: "Main menu" });
  await expect(menu.getByRole("link", { name: "Update availability" })).toHaveCount(0);
  await expect(menu.getByRole("link", { name: "Find workers" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Settings", exact: true })).toHaveCount(0);

  // Regression: opening another screen within 15 s of Home must still load its data.
  await menu.getByRole("link", { name: "Workers", exact: true }).click();
  await expect(page.getByRole("table")).toBeVisible();
  const tabs = page.getByRole("navigation", { name: "Workers" });
  await expect(tabs.getByRole("link", { name: "Worker list" })).toHaveAttribute("aria-current", "page");
  await expect(tabs.getByRole("link", { name: "Update availability" })).toBeVisible();

  await page.getByRole("link", { name: "Add worker" }).click();
  const name = uniqName("Romeo Santos");
  await page.getByLabel("Full name (required)").fill(name);
  await expect(page.getByText("Still needed: at least one skill")).toBeVisible();
  // Skills are rows: a dropdown and years each; the first is the main skill.
  await page.getByLabel("Main skill").selectOption({ label: "Welder" });
  await page.getByLabel("Years", { exact: true }).first().fill("6");
  await page.getByRole("button", { name: "Add another skill" }).click();
  await page.getByLabel("Skill 2", { exact: true }).selectOption({ label: "Steelman" });
  await page.getByLabel("Years", { exact: true }).nth(1).fill("2");
  await page.getByLabel("Phone", { exact: true }).fill("0918 765 4321");
  await page.getByLabel("Province").first().selectOption("Tarlac");
  await page.getByLabel("City or town").first().fill("Capas");
  await page.getByLabel("I confirmed this with the worker today").check();
  await expect(page.getByText("Ready to submit")).toBeVisible();
  await page.getByRole("button", { name: "Save worker" }).click();

  await expect(page.getByRole("status").filter({ hasText: "Worker added." })).toBeVisible();
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(page.getByText("Confirmed today")).toBeVisible();
  await expect(page.getByText("Added worker " + name)).toBeVisible();
  // Contributor never sees Admin-only archive.
  await expect(page.getByRole("button", { name: "Archive worker" })).toHaveCount(0);
});

test("unsaved changes are protected on in-app navigation", async ({ page }) => {
  const user = await makeUser("contributor");
  await signIn(page, user, "/workers/new");
  await page.getByLabel("Full name (required)").fill("Half typed");
  await page.getByRole("link", { name: "Dashboard" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("Leave without saving?");
  await dialog.getByRole("button", { name: "Keep editing" }).click();
  await expect(page.getByLabel("Full name (required)")).toHaveValue("Half typed");
  await page.getByRole("link", { name: "Dashboard" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Leave without saving" }).click();
  await expect(page).toHaveURL("http://localhost:5173/");
});

test("Viewer can read but has no write actions", async ({ page }) => {
  const user = await makeUser("viewer");
  await signIn(page, user, "/workers");
  await expect(page.getByRole("table")).toBeVisible();
  await expect(page.getByRole("link", { name: "Add worker" })).toHaveCount(0);
  await page.goto("/workers/new");
  await expect(page.getByText("You don’t have permission to open this page")).toBeVisible();
});

test("Admin archives a worker with a reason and can restore it", async ({ page }) => {
  const admin = await makeUser("admin");
  await signIn(page, admin, "/workers/new");
  const name = uniqName("Archive Test");
  await page.getByLabel("Full name (required)").fill(name);
  await page.getByLabel("Main skill").selectOption({ label: "Mason" });
  await page.getByRole("button", { name: "Save worker" }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();

  await page.getByRole("button", { name: "Archive worker" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByRole("button", { name: "Archive worker" })).toBeDisabled();
  await dialog.getByLabel("Reason (required)").fill("Retired from construction");
  await expect(dialog.getByRole("button", { name: "Back" })).toBeVisible();
  await dialog.getByRole("button", { name: "Archive worker" }).click();
  await expect(page.getByText(/Archived .* — Retired from construction/)).toBeVisible();
  await page.getByRole("button", { name: "Restore worker" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Restore worker" }).click();
  await expect(page.getByRole("button", { name: "Archive worker" })).toBeVisible();
});

test("phone layout: tables become cards and nothing scrolls sideways", async ({ page }) => {
  const user = await makeUser("viewer");
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, user, "/workers");
  await expect(page.getByRole("table")).toBeVisible();
  await expect(page.locator(".k-table thead")).toHaveCSS("position", "absolute");
  await expectNoSideScroll(page);
  await page.screenshot({ path: "test-screens/day1-workers-phone.png", fullPage: true });
  await page.screenshot({ path: "test-screens/day1-topbar-phone.png", clip: { x: 0, y: 0, width: 375, height: 420 } });
  await page.goto("/");
  await expectNoSideScroll(page);
  await page.screenshot({ path: "test-screens/day1-home-phone.png", fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/workers");
  await expect(page.getByRole("table")).toBeVisible();
  await page.screenshot({ path: "test-screens/day1-workers-desktop.png", fullPage: true });
});
