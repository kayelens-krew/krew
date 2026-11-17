import { expect, test } from "@playwright/test";
import { service } from "../db/helpers";
import { makeUser, signIn, signOut, uniqName } from "./fixtures";

test("owners and Deployers start on their own projects, on Projects and on Home", async ({ page }) => {
  const owner = await makeUser("owner", uniqName("Mine Owner"));
  const deployer = await makeUser("deployer", uniqName("Mine Deployer"));
  const { data: skill } = await service.from("skills").select("id").eq("label", "Mason").single();
  const { data: mine } = await service.from("projects")
    .insert({ name: uniqName("My Site"), status: "active", owner_id: owner.id }).select("id, name").single();
  const { data: other } = await service.from("projects")
    .insert({ name: uniqName("Other Site"), status: "active" }).select("id, name").single();
  await service.from("project_deployers").insert({ project_id: mine!.id, user_id: deployer.id });
  await service.from("project_requirements").insert({ project_id: mine!.id, skill_id: skill!.id, headcount: 2 });

  for (const user of [owner, deployer]) {
    await signIn(page, user, "/projects");
    await expect(page.getByRole("tab", { name: "My projects (1)" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("link", { name: mine!.name })).toBeVisible();
    await expect(page.getByRole("link", { name: other!.name })).toHaveCount(0);
    await page.getByRole("tab", { name: "All current" }).click();
    await expect(page.getByRole("link", { name: other!.name })).toBeVisible();

    await page.goto("/");
    await expect(page.getByRole("link", { name: /^1\s*My projects$/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /^1\s*My projects short of workers$/ })).toBeVisible();
    const gaps = page.getByRole("region", { name: "Gaps on my projects" });
    await expect(gaps).toContainText(mine!.name);
    await expect(gaps).not.toContainText(other!.name);
    await signOut(page);
  }
});

test("someone with no projects is pointed to all current projects", async ({ page }) => {
  const deployer = await makeUser("deployer");
  await signIn(page, deployer, "/projects");
  await expect(page.getByText("No projects of yours yet")).toBeVisible();
  await page.getByRole("button", { name: "See all current projects" }).click();
  await expect(page.getByRole("tab", { name: "All current" })).toHaveAttribute("aria-selected", "true");
});
