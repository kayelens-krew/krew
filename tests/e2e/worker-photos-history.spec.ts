import { expect, test, type Page } from "@playwright/test";
import { fixtureWorker, makeUser, signIn, signOut, uniqName } from "./fixtures";

const status = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });

// A valid 1×1 PNG, so the browser can decode and resize it.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

test("a Contributor adds a photo and a past job; a Viewer sees both read-only", async ({ page }) => {
  const contributor = await makeUser("contributor");
  const viewer = await makeUser("viewer");
  const name = uniqName("Photo Pia");
  const workerId = await fixtureWorker(name, "Mason");

  await signIn(page, contributor, `/workers/${workerId}`);
  await page.getByLabel("Add photo").setInputFiles({ name: "pia.png", mimeType: "image/png", buffer: PNG });
  await expect(status(page, "Photo added.")).toBeVisible();
  await expect(page.getByRole("img", { name: `Photo of ${name}` })).toBeVisible();

  await page.getByRole("button", { name: "Add past job" }).click();
  const dialog = page.getByRole("dialog", { name: "Add past job" });
  await dialog.getByLabel("Site or project (required)").fill("Clark Warehouse");
  await dialog.getByLabel("Company or employer").fill("Acme Builders");
  await dialog.getByLabel("Role or trade").fill("Mason");
  await dialog.getByLabel("Started").fill("2024-01-15");
  await dialog.getByLabel("Finished").fill("2024-03-01");
  await dialog.getByRole("button", { name: "Save past job" }).click();
  await expect(status(page, "Past job added.")).toBeVisible();
  const pastJobs = page.getByRole("region", { name: "Past jobs" });
  await expect(pastJobs).toContainText("Clark Warehouse · Acme Builders");
  await expect(pastJobs).toContainText("Mason · Jan 15, 2024 – Mar 1, 2024");

  // The directory shows the photo next to the name.
  await page.goto(`/workers?q=${encodeURIComponent(name)}`);
  await expect(page.getByRole("row", { name: new RegExp(name) }).locator("img.k-avatar")).toBeVisible();
  await signOut(page);

  await signIn(page, viewer, `/workers/${workerId}`);
  await expect(page.getByRole("img", { name: `Photo of ${name}` })).toBeVisible();
  await expect(page.getByRole("region", { name: "Past jobs" })).toContainText("Clark Warehouse");
  await expect(page.getByText("Add photo")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add past job" })).toHaveCount(0);
});
