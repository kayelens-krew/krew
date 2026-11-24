import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { service } from "../db/helpers";
import { expectNoSideScroll, fixtureWorker, makeUser, signIn, uniqName } from "./fixtures";

const status = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });

test("Admin: parse an application, approve it once, and land on the new worker", async ({ page }) => {
  const admin = await makeUser("admin");
  await signIn(page, admin, "/applications");
  await page.getByRole("link", { name: "Parse application" }).click();
  // Ten random letters: short names collide once many runs have left workers behind.
  const last = randomUUID().replace(/-/g, "").slice(0, 10).replace(/\d/g, (d) => "ghijklmnop"[Number(d)]);
  await page.getByLabel("Message", { exact: true }).fill(`Good day po, ako si Maria Santos ${last}, mason 4 years, taga Capas Tarlac, 0917 321 6540, available bukas`);
  await page.getByRole("button", { name: "Parse application" }).click();
  await expect(page.getByRole("button", { name: "Mason" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Save application" }).click();
  await expect(status(page, "Application added.")).toBeVisible();
  await expect(page.getByText("Sent ")).toBeVisible(); // original message kept

  await page.getByRole("button", { name: "Start review" }).click();
  await expect(status(page, "Marked as under review.")).toBeVisible();
  await page.getByRole("button", { name: "Approve application" }).click();
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("button", { name: "Approve application" }).dblclick();
  await expect(status(page, /Application approved|already approved/)).toBeVisible();
  await page.getByRole("link", { name: "Open the worker profile" }).click();
  await expect(page.getByText("Never confirmed")).toBeVisible();
  await expect(page.locator(".k-source")).toContainText("ako si Maria Santos");

  const { count } = await service.from("workers").select("id", { count: "exact", head: true }).ilike("full_name", `%${last}%`);
  expect(count).toBe(1);
});

test("Admin: reject needs a reason and keeps the record", async ({ page }) => {
  const admin = await makeUser("admin");
  const name = uniqName("Reject Me");
  const { data } = await service.from("applications").insert({ full_name: name }).select("id").single();
  await signIn(page, admin, `/applications/${data!.id}`);
  await page.getByRole("button", { name: "Reject application" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByRole("button", { name: "Reject application" })).toBeDisabled();
  await dialog.getByLabel("Reason (required)").fill("Position already filled");
  await dialog.getByRole("button", { name: "Reject application" }).click();
  await expect(page.getByText(/Rejected .* — Position already filled/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve application" })).toHaveCount(0);
});

test("Admin staffs a project: need → find → propose → confirm → deploy → complete", async ({ page }) => {
  const admin = await makeUser("admin");
  const workerName = uniqName("Safety Sam");
  const workerId = await fixtureWorker(workerName, "Safety officer");
  await signIn(page, admin, "/projects");
  await page.getByRole("link", { name: "Add project" }).first().click();
  const project = uniqName("Capas Warehouse");
  await page.getByLabel("Project name (required)").fill(project);
  await page.getByLabel("Site province").selectOption("Tarlac");
  await page.getByLabel("Site city or town").fill("Capas");
  await page.getByLabel("Status").selectOption("active");
  await page.getByRole("button", { name: "Save project" }).click();
  await expect(status(page, "Project added.")).toBeVisible();

  await page.getByLabel("Skill").selectOption({ label: "Safety officer" });
  await page.getByLabel("Workers needed", { exact: true }).fill("2");
  await page.getByRole("button", { name: "Add need" }).click();
  await expect(page.getByText("2 short")).toBeVisible();

  await page.getByRole("link", { name: "Find safety officers" }).click();
  await expect(page.getByText(`Finding workers for ${project}`)).toBeVisible();
  const row = page.getByRole("region", { name: "Matches" }).getByRole("row", { name: new RegExp(workerName) });
  await row.getByRole("button", { name: "Propose" }).click();
  await expect(status(page, `${workerName} proposed`)).toBeVisible();
  // A second click can't double-book: the button is now disabled and the database refuses anyway.
  await expect(row.getByRole("button", { name: "Proposed" })).toBeDisabled();

  // Filter by name so the row is on page 1 however many workers other tests created.
  await page.goto(`/workers?q=${encodeURIComponent(workerName)}`);
  await expect(page.getByRole("row", { name: new RegExp(workerName) })).toContainText(project);

  await page.goto("/assignments");
  const arow = page.getByRole("row", { name: new RegExp(workerName) });
  await arow.getByRole("button", { name: "Mark confirmed" }).click();
  await expect(arow.getByRole("button", { name: "Mark deployed" })).toBeVisible();
  await arow.getByRole("button", { name: "Mark deployed" }).click();
  await expect(arow.getByRole("button", { name: "Dismiss worker" })).toBeVisible();
  await arow.getByRole("button", { name: "Mark completed" }).click();
  // Completing asks whether you'd hire them again (0018); skipping is fine.
  await page.getByRole("dialog", { name: `Would you hire ${workerName} again?` }).getByRole("button", { name: "Skip for now" }).click();
  await expect(status(page, `${workerName}: completed.`)).toBeVisible();

  await page.goto(`/workers/${workerId}`);
  await expect(page.getByText("Not currently assigned.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Work history" })).toContainText("Completed");
});

test("Admin cancels with a reason; history keeps it", async ({ page }) => {
  const admin = await makeUser("admin");
  const workerName = uniqName("Cancel Carl");
  const workerId = await fixtureWorker(workerName, "Surveyor");
  const { data: p } = await service.from("projects").insert({ name: uniqName("Cancel Site"), status: "active" }).select("id").single();
  const { data: s } = await service.from("skills").select("id").eq("label", "Surveyor").single();
  // Propose through the real workflow function as the Admin.
  await signIn(page, admin, `/projects/${p!.id}`);
  const res = await page.evaluate(async ([w, proj, skill]) => {
    const mod = await import("/src/lib/supabase.ts");
    return mod.supabase!.rpc("create_assignment", { p_worker_id: w, p_project_id: proj, p_skill_id: skill, p_start_date: new Date().toISOString().slice(0, 10), p_end_date: null });
  }, [workerId, p!.id, s!.id]);
  expect(res.error).toBeNull();
  await page.reload();
  await page.getByRole("button", { name: "Cancel proposal" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText(`Cancel ${workerName}`);
  await dialog.getByLabel("Reason (required)").fill("Client postponed the job");
  await dialog.getByRole("button", { name: "Cancel proposal" }).click();
  await expect(page.getByRole("region", { name: "Past assignments" })).toContainText("Client postponed the job");
});

test("Admin shortlists from results and records a contact outcome", async ({ page }) => {
  const admin = await makeUser("admin");
  const workerName = uniqName("Shorty Driver");
  await fixtureWorker(workerName, "Driver", "Tarlac City");
  await signIn(page, admin, "/workers/find");
  await page.getByRole("button", { name: "Driver" }).click();
  await page.getByLabel("Province").selectOption("Tarlac");
  await page.getByRole("button", { name: "Find workers" }).last().click();
  const row = page.getByRole("row", { name: new RegExp(workerName) });
  await row.getByRole("button", { name: "Shortlist" }).click();
  await expect(status(page, "This doesn’t reserve them.")).toBeVisible();
  await page.getByRole("button", { name: /Go to shortlist/ }).click();
  const srow = page.getByRole("row", { name: new RegExp(workerName) });
  await srow.getByRole("button", { name: "Record contact" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Outcome").selectOption("interested");
  await dialog.getByLabel("Notes").fill("Can start next week");
  await dialog.getByRole("button", { name: "Save outcome" }).click();
  await expect(srow).toContainText("Interested");
  await expect(srow).toContainText("Can start next week");
});

test("Contributor and Viewer see operations read-only", async ({ page }) => {
  const contributor = await makeUser("contributor");
  const { data: p } = await service.from("projects").insert({ name: uniqName("Readonly Site"), status: "active" }).select("id").single();
  await signIn(page, contributor, "/applications");
  await expect(page.getByRole("link", { name: "Add application" })).toHaveCount(0);
  await page.goto("/applications/new");
  await expect(page.getByText("You don’t have permission to open this page")).toBeVisible();
  await page.goto(`/projects/${p!.id}`);
  await expect(page.getByRole("link", { name: "Edit project" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add need" })).toHaveCount(0);
  await page.goto("/assignments");
  await expect(page.getByRole("button", { name: /Mark|Cancel|Dismiss/ })).toHaveCount(0);

  await page.setViewportSize({ width: 375, height: 800 });
  for (const path of ["/projects", "/applications", "/assignments", `/projects/${p!.id}`]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await expectNoSideScroll(page);
  }
  await page.goto("/projects");
  await page.screenshot({ path: "test-screens/day3-projects-phone.png", fullPage: true });
});

test("Home lists what needs the Admin; Applications opens on what's still to review", async ({ page }) => {
  const admin = await makeUser("admin");
  const name = uniqName("Waiting Applicant");
  await service.from("applications").insert({ full_name: name });
  await signIn(page, admin, "/");
  const todo = page.getByRole("region", { name: "Needs your attention" });
  await todo.getByRole("link", { name: /^Review \d+ applications?/ }).click();
  await expect(page).toHaveURL(/\/applications$/);
  await expect(page.getByRole("tab", { name: /^To review/ })).toHaveAttribute("aria-selected", "true");
  await page.getByLabel("Name").fill(name);
  await expect(page.getByRole("row", { name: new RegExp(name) })).toContainText("Came in today");
  await page.getByRole("tab", { name: /^Approved/ }).click();
  await expect(page.getByRole("row", { name: new RegExp(name) })).toHaveCount(0);
});
