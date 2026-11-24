import { expect, test, type Page } from "@playwright/test";
import { fixtureWorker, makeUser, signIn, signOut, uniqName } from "./fixtures";

const status = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });

test("a Contributor adds a photo and a past job; a Viewer sees both read-only", async ({ page }) => {
  const contributor = await makeUser("contributor");
  const viewer = await makeUser("viewer");
  const name = uniqName("Photo Pia");
  const workerId = await fixtureWorker(name, "Mason");

  await signIn(page, contributor, `/workers/${workerId}`);
  // A wide photo: left half red, right half blue. Picking it opens the crop dialog first.
  const wide = Buffer.from(await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 300; c.height = 150;
    const x = c.getContext("2d")!;
    x.fillStyle = "#ff0000"; x.fillRect(0, 0, 150, 150);
    x.fillStyle = "#0000ff"; x.fillRect(150, 0, 150, 150);
    return c.toDataURL("image/png").split(",")[1];
  }), "base64");
  await page.getByLabel("Add photo").setInputFiles({ name: "pia.png", mimeType: "image/png", buffer: wide });
  const crop = page.getByRole("dialog", { name: `Crop photo of ${name}` });
  // Cancel uploads nothing.
  await crop.getByRole("button", { name: "Cancel" }).click();
  await expect(crop).toHaveCount(0);
  await expect(page.getByRole("img", { name: `Photo of ${name}` })).toHaveCount(0);

  await page.getByLabel("Add photo").setInputFiles({ name: "pia.png", mimeType: "image/png", buffer: wide });
  // Move the photo right as far as it goes (the keyboard does the same as dragging), so only red is in the square.
  const area = crop.getByRole("img", { name: /Photo to crop/ });
  await area.focus();
  for (let i = 0; i < 20; i++) await page.keyboard.press("Shift+ArrowLeft");
  await crop.getByRole("button", { name: "Use photo" }).click();
  await expect(status(page, "Photo added.")).toBeVisible();
  const avatar = page.getByRole("img", { name: `Photo of ${name}` });
  await expect(avatar).toBeVisible();
  // The saved photo is the 512px square from the crop: all red, no blue.
  const saved = await avatar.evaluate(async (img: HTMLImageElement) => {
    const bitmap = await createImageBitmap(await (await fetch(img.src)).blob());
    const c = document.createElement("canvas");
    c.width = bitmap.width; c.height = bitmap.height;
    const x = c.getContext("2d")!;
    x.drawImage(bitmap, 0, 0);
    const [r, , b] = x.getImageData(bitmap.width - 20, bitmap.height / 2, 1, 1).data;
    return { w: bitmap.width, h: bitmap.height, r, b };
  });
  expect(saved).toMatchObject({ w: 512, h: 512 });
  expect(saved.r).toBeGreaterThan(200);
  expect(saved.b).toBeLessThan(60);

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
