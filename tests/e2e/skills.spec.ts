import { expect, test, type Page } from "@playwright/test";
import { expectNoSideScroll, makeUser, signIn, uniqName } from "./fixtures";

const status = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });

test("Admin adds a skill and its words, renames it and turns it off", async ({ page }) => {
  const admin = await makeUser("admin");
  await signIn(page, admin);
  await page.getByRole("complementary", { name: "Main menu" }).getByRole("link", { name: "Settings" }).click();
  await page.getByRole("navigation", { name: "Settings" }).getByRole("link", { name: "Skills" }).click();
  await expect(page).toHaveURL(/\/skills$/);

  const label = uniqName("Glazier");
  await page.getByLabel("Skill name").fill(label);
  await page.getByRole("button", { name: "Add skill" }).click();
  await expect(status(page, `${label} added.`)).toBeVisible();
  // Same name in another case is refused before saving.
  await page.getByLabel("Skill name").fill(label.toUpperCase());
  await page.getByRole("button", { name: "Add skill" }).click();
  await expect(page.getByRole("alert")).toContainText("There’s already a skill called");

  await page.getByLabel("Skill or word").fill(label);
  await page.getByRole("button", { name: `Edit ${label}` }).click();
  const dialog = page.getByRole("dialog");
  const word = `salamin-${label.slice(-5)}`;
  await dialog.getByLabel("Add a word").fill(`  ${word.toUpperCase()} `);
  await dialog.getByRole("button", { name: "Add word" }).click();
  await expect(dialog.getByRole("button", { name: `Remove “${word}”` })).toBeVisible();
  // A word already used by another skill is refused with its owner named.
  await dialog.getByLabel("Add a word").fill("welder");
  await dialog.getByRole("button", { name: "Add word" }).click();
  await expect(dialog).toContainText(/already a word for Welder|already listed/);

  const renamed = `${label} Pro`;
  await dialog.getByLabel("Skill name").fill(renamed);
  await dialog.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByRole("dialog", { name: `Edit ${renamed}` })).toBeVisible();

  await page.getByRole("dialog").getByRole("button", { name: "Turn off skill" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Turn off skill" }).click();
  await expect(page.getByRole("dialog", { name: `Edit ${renamed}` }).getByRole("button", { name: "Turn skill back on" })).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByLabel("Skill or word").fill(renamed);
  await expect(page.getByRole("row", { name: new RegExp(renamed) })).toContainText("Turned off");

  // Turned-off skills drop out of the pickers.
  await page.goto("/workers");
  await expect(page.getByLabel("Skill").locator("option", { hasText: renamed })).toHaveCount(0);

  await page.setViewportSize({ width: 375, height: 800 });
  // The old address still works.
  await page.goto("/skills?q=weld");
  await expect(page).toHaveURL(/\/settings\/skills\?q=weld$/);
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  await expectNoSideScroll(page);
});

test("only Admins see and open Skills", async ({ page }) => {
  const contributor = await makeUser("contributor");
  await signIn(page, contributor);
  await expect(page.getByRole("complementary", { name: "Main menu" }).getByRole("link", { name: "Settings" })).toHaveCount(0);
  await page.goto("/settings/skills");
  await expect(page.getByText("You don’t have permission to open this page")).toBeVisible();
});
