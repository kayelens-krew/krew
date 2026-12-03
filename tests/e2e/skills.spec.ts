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
  const pane = page.getByRole("region", { name: "Skills" });
  await pane.getByRole("button", { name: "Add skill" }).click();
  const add = page.getByRole("dialog", { name: "Add a skill" });
  await add.getByLabel("Skill name").fill(label);
  await add.getByRole("button", { name: "Add skill" }).click();
  await expect(status(page, `${label} added.`)).toBeVisible();
  await expect(add).toHaveCount(0);
  // Same name in another case is refused before saving.
  await pane.getByRole("button", { name: "Add skill" }).click();
  await add.getByLabel("Skill name").fill(label.toUpperCase());
  await add.getByRole("button", { name: "Add skill" }).click();
  await expect(add.getByRole("alert")).toContainText("There’s already a skill called");
  await add.getByRole("button", { name: "Cancel" }).click();

  // A new skill has no words yet, so it's under Needs attention.
  await page.getByRole("navigation", { name: "Skills lists" }).getByRole("button", { name: /^No parser words/ }).click();
  await expect(pane.getByRole("row", { name: new RegExp(label) })).toBeVisible();
  await pane.getByLabel("Search skills and words").fill(label);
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
  await page.getByRole("navigation", { name: "Skills lists" }).getByRole("button", { name: /^Turned off/ }).click();
  await pane.getByLabel("Search skills and words").fill(renamed);
  await expect(pane.getByRole("row", { name: new RegExp(renamed) })).toContainText("Turned off");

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
