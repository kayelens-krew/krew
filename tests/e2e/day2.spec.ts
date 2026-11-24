import { expect, test } from "@playwright/test";
import { backdateConfirmation, service } from "../db/helpers";
import { expectNoSideScroll, makeUser, signIn, uniqName, signOut } from "./fixtures";

test("Contributor parses a Taglish message, reviews flagged fields and saves with the original text", async ({ page }) => {
  const user = await makeUser("contributor");
  await signIn(page, user, "/workers");
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: /Add from a chat message/ }).click();
  const name = uniqName("Juan Dela Cruz").replace(/ \w+$/, "");
  const suffix = Array.from({ length: 5 }, () => "abcdefghijklmnopqrstuvwxyz"[Math.floor(Math.random() * 26)]).join("");
  await page.getByLabel("Message", { exact: true }).fill(`ako si Juan Dela Cruz ${suffix}, welder 5 yrs, taga Pasig, available next Monday`);
  await page.getByLabel("Date the message was sent").fill("2026-10-05");
  await page.getByRole("button", { name: "Parse worker details" }).click();

  // Original text beside the editable draft, with the relative date explained.
  await expect(page.getByText(/“next monday” was read as/)).toContainText("Oct 12, 2026");
  await expect(page.getByText("No phone number found.")).toBeVisible();
  await expect(page.getByLabel(/Full name/)).toHaveValue(new RegExp(`^${name}`));
  await expect(page.getByLabel("Province").first()).toHaveValue("Metro Manila");
  await expect(page.getByLabel(/Available from/)).toHaveValue("2026-10-12");
  await expect(page.getByLabel(/Phone/)).toHaveValue("");
  await expect(page.getByRole("button", { name: "Welder" })).toHaveAttribute("aria-pressed", "true");

  // Reviewer adds the missing phone, then saves.
  await page.getByLabel(/Phone/).fill("0917 222 3333");
  await page.getByRole("button", { name: "Save worker" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Worker added from the message." })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Original message" })).toBeVisible();
  await expect(page.locator(".k-source")).toContainText("taga Pasig");
});

test("Viewer finds welders near Capas: confirmed matches, separate needs-confirmation group, explained reasons", async ({ page }) => {
  const user = await makeUser("viewer");
  // The old /find address opens the Find workers tab.
  await signIn(page, user, "/find");
  await expect(page).toHaveURL(/\/workers\/find$/);
  await expect(page.getByRole("navigation", { name: "Workers" }).getByRole("link", { name: "Find workers" })).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: "Welder" }).click();
  await page.getByLabel("Province").selectOption("Tarlac");
  await page.getByLabel("City or town").fill("Capas");
  await page.getByRole("button", { name: "Find workers" }).last().click();

  const matches = page.getByRole("region", { name: "Matches" });
  const pending = page.getByRole("region", { name: "Needs confirmation" });
  await expect(matches.getByRole("row", { name: /Sample Andres Bautista/ })).toContainText("Same province · Willing to travel");
  // Each match says why it fits, as ticks; what still needs checking is flagged.
  const why = matches.getByRole("row", { name: /Sample Andres Bautista/ }).getByRole("list", { name: "Why they fit" });
  await expect(why.getByRole("listitem").filter({ hasText: "Welder" })).toContainText("Fits:");
  await expect(why.getByRole("listitem").filter({ hasText: "Willing to travel" })).toContainText("Fits:");
  await expect(matches).toContainText("Best matches first");
  const ivan = pending.getByRole("row", { name: /Sample Ivan Jimenez/ }).getByRole("list", { name: "Why they fit" });
  await expect(ivan.getByRole("listitem").filter({ hasText: /Confirmed|Never confirmed/ })).toContainText("Check:");
  await expect(pending.getByRole("row", { name: /Sample Ivan Jimenez/ })).toContainText("Preferred work area");
  await expect(pending.getByRole("row", { name: /Sample Carlos Dizon/ })).toBeVisible();
  // Not relaxed: Gino is available only later; Bea isn't a welder.
  await expect(page.getByText("Sample Gino Hernandez")).toHaveCount(0);
  await expect(page.getByText("Sample Bea Cruz")).toHaveCount(0);
  await expect(page.getByText(/available only after/)).toBeVisible();
  await expect(page.getByText(/%|km|score/i)).toHaveCount(0);
  // Viewers get no Admin actions.
  await expect(page.getByRole("button", { name: /Shortlist|Propose/ })).toHaveCount(0);

  await page.setViewportSize({ width: 375, height: 800 });
  await expectNoSideScroll(page);
  await page.screenshot({ path: "test-screens/day2-find-phone.png", fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({ path: "test-screens/day2-find-desktop.png", fullPage: true });
});

test("no matches shows guidance and Adjust filters keeps the job details", async ({ page }) => {
  const user = await makeUser("viewer");
  await signIn(page, user, "/workers/find");
  await page.getByRole("button", { name: "Aircon technician" }).click();
  await page.getByRole("button", { name: "Scaffolder" }).click();
  await expect(page.getByText("Still needed")).toHaveCount(0);
  await page.getByRole("button", { name: "Find workers" }).last().click();
  await expect(page.getByRole("heading", { name: "No matches" })).toBeVisible();
  await page.getByRole("button", { name: "Adjust filters" }).click();
  await expect(page.getByRole("button", { name: "Scaffolder" })).toHaveAttribute("aria-pressed", "true");
});

test("Contributor confirms a stale worker on Update availability; Admin-only freshness setting", async ({ page }) => {
  const contributor = await makeUser("contributor");
  const name = uniqName("Stale Worker");
  const { data: skill } = await service.from("skills").select("id").eq("label", "Painter").single();
  const { data: w, error } = await service.from("workers").insert({ full_name: name, phone: "0917 999 0000" }).select("id").single();
  if (error) throw error;
  await service.from("worker_skills").insert({ worker_id: w!.id, skill_id: skill!.id, is_primary: true });
  await backdateConfirmation(w!.id, new Date(Date.now() - 20 * 86_400_000).toISOString());

  await signIn(page, contributor, "/availability");
  await expect(page.getByRole("button", { name: /Freshness/ })).toHaveCount(0);
  // Search by name: earlier runs leave other stale workers, so this one may not be on page 1.
  await page.getByLabel("Name").fill(name);
  const row = page.getByRole("row", { name: new RegExp(name) });
  await expect(row).toContainText("Last confirmed 20 days ago");
  await row.getByRole("button", { name: "Confirm available" }).click();
  await expect(page.getByRole("status").filter({ hasText: `${name} confirmed available.` })).toBeVisible();
  await expect(page.getByRole("row", { name: new RegExp(name) })).toHaveCount(0);

  const { data: after } = await service.from("workers").select("availability_confirmed_by").eq("id", w!.id).single();
  expect(after!.availability_confirmed_by).toBe(contributor.id);

  const admin = await makeUser("admin");
  await signOut(page);
  await signIn(page, admin, "/workers/availability");
  await page.getByRole("button", { name: "Freshness: 7 days" }).click();
  await page.getByLabel("Days (1–90)").fill("0");
  await expect(page.getByRole("button", { name: "Save setting" })).toBeDisabled();
  await page.getByRole("button", { name: "Keep 7 days" }).click();
});
