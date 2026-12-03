import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { service, sql } from "../db/helpers";
import { fixtureWorker, makeUser, signIn, uniqName } from "./fixtures";

test("a Contributor imports workers pasted from a spreadsheet; problems and likely duplicates are held back", async ({ page }) => {
  const contributor = await makeUser("contributor");
  const existing = uniqName("Existing Mason");
  await fixtureWorker(existing, "Mason");
  // Random names: earlier runs leave similar ones behind, which the duplicate check (rightly) flags.
  const rand = () => randomUUID().replace(/-/g, "").slice(0, 10);
  const fresh = `Imp${rand()} Carp${rand()}`;
  const second = `Imp${rand()} Weld${rand()}`;

  await signIn(page, contributor, "/workers");
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: /Add many from a file/ }).click();
  await expect(page.getByRole("heading", { name: "Import workers" })).toBeVisible();
  await page.getByLabel("Or paste the cells here").fill([
    "Pangalan\tCP Number\tBayan\tTrabaho\tCertifications\tRemarks",
    // A phone number no earlier run has used, so the row isn't flagged as already in KREW.
    `${fresh}\t0917 ${String(Date.now()).slice(-7, -4)} ${String(Date.now()).slice(-4)}\tCapas\tKarpintero\tSafety Orientation (expires 2030-01-31)\tFrom the old list`,
    `${existing}\t0917 444 5555\tCapas\tMason\t\t`,
    `No Skill Person\t0917 000 0000\tCapas\tJuggler\t\t`,
    `${second}\t\tTarlac City\tWelder, Juggler\t\t`,
  ].join("\n"));
  await expect(page.getByText("4 rows. Reading: Name, Phone, City, Skills, Certifications, Notes.")).toBeVisible();
  await page.getByRole("button", { name: "Check 3 workers" }).click();

  const table = page.getByRole("region", { name: "2. Check and import" });
  await expect(table.getByRole("row", { name: new RegExp(existing) })).toContainText(`Already in KREW? ${existing}`, { timeout: 30_000 });
  await expect(table.getByRole("row", { name: /No Skill Person/ })).toContainText("None of its skills are in the skill list");
  await expect(table.getByRole("row", { name: new RegExp(second) })).toContainText("Skipped skill not in the skill list: Juggler");
  await expect(table.getByLabel(`Import row 3, ${existing}`)).not.toBeChecked();
  await table.getByRole("button", { name: "Import 2 workers" }).click();
  await expect(page.getByText("Added 2 workers.")).toBeVisible({ timeout: 30_000 });

  const { data } = await service.from("workers").select("full_name, city, province, notes, certifications").in("full_name", [fresh, second]).order("full_name");
  expect(data).toEqual(expect.arrayContaining([
    { full_name: fresh, city: "Capas", province: "Tarlac", notes: "From the old list", certifications: [{ name: "Safety Orientation", expires_on: "2030-01-31" }] },
    expect.objectContaining({ full_name: second, city: "Tarlac City", province: "Tarlac" }),
  ]));
  expect((await service.from("workers").select("id").eq("full_name", existing)).data).toHaveLength(1);
});

test("marking a job completed asks whether you'd hire the worker again; it shows on the profile", async ({ page }) => {
  const admin = await makeUser("admin");
  const name = uniqName("Rehire Rico");
  const workerId = await fixtureWorker(name, "Scaffolder");
  const { data: skill } = await service.from("skills").select("id").eq("label", "Scaffolder").single();
  const today = new Date().toISOString().slice(0, 10);
  const { data: project } = await service.from("projects")
    .insert({ name: uniqName("Rehire Site"), site_province: "Tarlac", site_city: "Capas", start_date: today, status: "active" }).select("id, name").single();
  // A deployed assignment, set up directly (the workflow functions need a signed-in Admin).
  await sql(`begin; set local session_replication_role = replica;
    insert into public.assignments (worker_id, project_id, skill_id, start_date, status, confirmed_at, deployed_at)
    values ('${workerId}', '${project!.id}', '${skill!.id}', '${today}', 'deployed', now(), now()); commit;`);

  await signIn(page, admin, `/projects/${project!.id}`);
  await page.getByRole("row", { name: new RegExp(name) }).getByRole("button", { name: "Mark completed" }).click();
  const dialog = page.getByRole("dialog", { name: `Would you hire ${name} again?` });
  await dialog.getByLabel("No", { exact: true }).check();
  await dialog.getByLabel("Note (optional)").fill("Left the site early twice");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status").filter({ hasText: `Noted you wouldn’t hire ${name} again.` })).toBeVisible();

  await page.goto(`/workers/${workerId}`);
  const history = page.getByRole("region", { name: "Work history" });
  await expect(history).toContainText("Wouldn’t rehire");
  await expect(history).toContainText("“Left the site early twice”");
  // Change of mind.
  await history.getByRole("button", { name: `Change rehire note for ${project!.name}` }).click();
  await page.getByRole("dialog").getByLabel("Yes, would hire again").check();
  await page.getByRole("dialog").getByLabel("Note (optional)").fill("Fine after a talk");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(history).toContainText("Would rehire");
  await expect(history).toContainText("“Fine after a talk”");
  // Find workers shows the same record (worker_rehire; covered by tests/db/rehire.test.ts).
});

test("Home shows certifications expiring soon to people who keep worker records", async ({ page }) => {
  const contributor = await makeUser("contributor");
  const name = uniqName("Cert Carla");
  const workerId = await fixtureWorker(name, "Welder");
  const [{ d }] = await sql<{ d: string }>("select to_char((now() at time zone 'Asia/Manila')::date - 29, 'YYYY-MM-DD') as d");
  // Home shows only the most urgent few, and earlier runs leave test certifications behind: clear those first.
  await service.from("workers").update({ certifications: [] }).like("full_name", "Cert Carla %").neq("id", workerId);
  await service.from("workers").update({ certifications: [{ name: "NC II Welding", expires_on: d }] }).eq("id", workerId);
  await signIn(page, contributor);
  const panel = page.getByRole("region", { name: "Certifications expiring" });
  await expect(panel.getByRole("listitem").filter({ hasText: name })).toContainText("NC II Welding");
  await expect(panel.getByRole("listitem").filter({ hasText: name })).toContainText("Expired 29 days ago");
});

test("after an Admin sets a new password, the person's open session is signed out with an explanation", async ({ page, browser }) => {
  test.setTimeout(150_000);
  const admin = await makeUser("admin");
  // A unique name: accounts from earlier runs stay behind, and a repeated name matches twice.
  const viewer = await makeUser("viewer", uniqName("Vince Viewer"));
  await signIn(page, viewer);

  const adminContext = await browser.newContext();
  const adminPage = await adminContext.newPage();
  await signIn(adminPage, admin, "/settings/access");
  await adminPage.getByLabel("Search names, usernames, emails").fill(viewer.username);
  await adminPage.getByRole("button", { name: `Edit ${viewer.name}` }).click();
  await adminPage.getByRole("dialog", { name: `Edit ${viewer.name}` }).getByRole("button", { name: "Set password" }).click();
  const reset = adminPage.getByRole("dialog", { name: `Set a new password for ${viewer.name}` });
  const newPassword = `New-${randomUUID().slice(0, 12)}`;
  await reset.getByLabel("New password", { exact: true }).fill(newPassword);
  await reset.getByLabel("Repeat new password").fill(newPassword);
  await reset.getByRole("button", { name: "Set password" }).click();
  await expect(adminPage.getByRole("status").filter({ hasText: `New password set for ${viewer.name}.` })).toBeVisible({ timeout: 30_000 });
  await adminContext.close();

  // Coming back to the tab re-checks the account (it also happens once a minute).
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page).toHaveURL(/\/sign-in/, { timeout: 15_000 });
  await expect(page.getByText("An Admin set a new password for your account, so you were signed out.")).toBeVisible();
  await signIn(page, { username: viewer.username, password: newPassword });
});
