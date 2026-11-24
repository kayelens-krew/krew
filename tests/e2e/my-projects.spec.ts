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
    // A Deployer gets it as a to-do; an owner, whose part is done, sees it at a glance.
    if (user === deployer) await expect(page.getByRole("link", { name: /^Find 2 workers for your projects/ })).toBeVisible();
    else await expect(page.getByRole("link", { name: /^1\s*My projects short of workers$/ })).toBeVisible();
    const requests = page.getByRole("region", { name: "Worker requests" });
    await expect(requests).toContainText(mine!.name);
    await expect(requests).toContainText("Mason0/2");
    await expect(requests).not.toContainText(other!.name);
    // Only the Deployer can act on a request from Home.
    const find = requests.getByRole("link", { name: `Find workers: Mason for ${mine!.name}` });
    await expect(find).toHaveCount(user === deployer ? 1 : 0);
    await signOut(page);
  }
});

test("a Deployer sees each request on their projects and opens Find workers from it", async ({ page }) => {
  const deployer = await makeUser("deployer", uniqName("Req Deployer"));
  const { data: skills } = await service.from("skills").select("id, label").in("label", ["Mason", "Carpenter"]);
  const mason = skills!.find((s) => s.label === "Mason")!;
  const carpenter = skills!.find((s) => s.label === "Carpenter")!;
  const { data: site } = await service.from("projects")
    .insert({ name: uniqName("Request Site"), status: "active", site_city: "Bacolod City", site_province: "Negros Occidental" })
    .select("id, name").single();
  await service.from("project_deployers").insert({ project_id: site!.id, user_id: deployer.id });
  await service.from("project_requirements").insert([
    { project_id: site!.id, skill_id: mason.id, headcount: 3 },
    { project_id: site!.id, skill_id: carpenter.id, headcount: 1 },
  ]);

  await signIn(page, deployer, "/");
  await expect(page.getByRole("link", { name: /^Find 4 workers for your projects/ })).toBeVisible();
  const requests = page.getByRole("region", { name: "Worker requests" });
  await expect(requests).toContainText("Mason0/3");
  await expect(requests).toContainText("3 short");
  await expect(requests).toContainText("Carpenter0/1");
  await expect(requests).toContainText("Bacolod City, Negros Occidental");
  await expect(requests).toContainText("Asked today");
  await requests.getByRole("link", { name: `Find workers: Mason for ${site!.name}` }).click();
  await expect(page).toHaveURL(new RegExp(`/workers/find\\?.*skills=${mason.id}.*project=${site!.id}`));

  // On Projects, a need still short opens Find workers too.
  await page.goto("/projects");
  await page.getByRole("link", { name: /^Carpenter/ }).click();
  await expect(page).toHaveURL(new RegExp(`/workers/find\\?.*skills=${carpenter.id}.*project=${site!.id}`));
});

test("on Projects, a staffing need opens the project for someone who can't deploy to it", async ({ page }) => {
  const viewer = await makeUser("viewer");
  const { data: skill } = await service.from("skills").select("id").eq("label", "Mason").single();
  const { data: site } = await service.from("projects")
    .insert({ name: uniqName("Viewer Site"), status: "active" }).select("id, name").single();
  await service.from("project_requirements").insert({ project_id: site!.id, skill_id: skill!.id, headcount: 1 });
  await signIn(page, viewer, "/projects");
  const card = page.getByRole("article").filter({ hasText: site!.name });
  await card.getByRole("link", { name: /^Mason/ }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${site!.id}$`));
});

test("someone with no projects is pointed to all current projects", async ({ page }) => {
  const deployer = await makeUser("deployer");
  await signIn(page, deployer, "/projects");
  await expect(page.getByText("No projects of yours yet")).toBeVisible();
  await page.getByRole("button", { name: "See all current projects" }).click();
  await expect(page.getByRole("tab", { name: "All current" })).toHaveAttribute("aria-selected", "true");
});
