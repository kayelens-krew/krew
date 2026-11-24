import { expect, test, type Page } from "@playwright/test";
import { service } from "../db/helpers";
import { fixtureWorker, makeUser, signIn, signOut, uniqName } from "./fixtures";

const status = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });

test("Admin sets the team; the owner requests workers; the Deployer assigns them", async ({ page }) => {
  const admin = await makeUser("admin");
  const owner = await makeUser("owner", uniqName("Olive Owner"));
  const deployer = await makeUser("deployer", uniqName("Dan Deployer"));
  const workerName = uniqName("Mason Mike");
  await fixtureWorker(workerName, "Mason");
  const { data: p } = await service.from("projects")
    .insert({ name: uniqName("Team Site"), site_province: "Tarlac", site_city: "Capas", status: "active" }).select("id, name").single();

  // Admin: owner and Deployer in the Team panel.
  await signIn(page, admin, `/projects/${p!.id}`);
  const team = page.getByRole("region", { name: "Team", exact: true });
  await team.getByLabel("Project owner").selectOption({ label: owner.name });
  await expect(status(page, `${owner.name} now owns this project.`)).toBeVisible();
  await team.getByLabel("Add a Deployer").selectOption({ label: deployer.name });
  await team.getByRole("button", { name: "Add Deployer" }).click();
  await expect(status(page, `${deployer.name} can now assign workers to this project.`)).toBeVisible();
  await expect(team).toContainText(deployer.name);
  await signOut(page);

  // Owner: adds a staffing need, but can't find or assign workers.
  await signIn(page, owner, `/projects/${p!.id}`);
  await page.getByLabel("Skill").selectOption({ label: "Mason" });
  await page.getByLabel("Workers needed", { exact: true }).fill("1");
  await page.getByRole("button", { name: "Add need" }).click();
  await expect(page.getByText("1 short")).toBeVisible();
  await expect(page.getByRole("link", { name: "Find masons" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Edit project" })).toHaveCount(0);
  await signOut(page);

  // Deployer: told about the request, finds and proposes a worker; can't change the need.
  await signIn(page, deployer, `/projects/${p!.id}`);
  await expect(page.getByRole("button", { name: "Add need" })).toHaveCount(0);
  await page.getByRole("link", { name: "Find masons" }).click();
  const row = page.getByRole("region", { name: "Matches" }).getByRole("row", { name: new RegExp(workerName) });
  await row.getByRole("button", { name: "Propose" }).click();
  await expect(status(page, `${workerName} proposed`)).toBeVisible();
  await page.goto(`/projects/${p!.id}`);
  const arow = page.getByRole("row", { name: new RegExp(workerName) });
  await arow.getByRole("button", { name: "Mark confirmed" }).click();
  await expect(arow.getByRole("button", { name: "Mark deployed" })).toBeVisible();
  const { data: notes } = await service.from("notifications").select("id, events!inner(action)")
    .eq("recipient_id", deployer.id).eq("events.action", "staffing.requested");
  expect(notes).toHaveLength(1);
});

test("Can also edit workers shows the worker screens to a Deployer", async ({ page }) => {
  const admin = await makeUser("admin");
  const deployer = await makeUser("deployer", uniqName("Contributing Deployer"));
  await signIn(page, admin, `/settings/access?q=${encodeURIComponent(deployer.name)}`);
  await page.getByRole("button", { name: `Edit ${deployer.name}` }).click();
  const edit = page.getByRole("dialog", { name: `Edit ${deployer.name}` });
  await edit.getByLabel("Can also edit workers").check();
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("row", { name: new RegExp(deployer.name) })).toContainText("Can also edit workers");
  await expect(status(page, `${deployer.name} can now add and edit workers too.`)).toBeVisible();
  await signOut(page);

  await signIn(page, deployer, "/workers");
  await expect(page.getByRole("link", { name: "Add worker" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Update availability" })).toBeVisible();
});
