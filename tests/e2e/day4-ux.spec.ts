import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectNoSideScroll, fixtureWorker, makeUser, signIn, uniqName } from "./fixtures";

const status = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });

/** Presses Tab until the target has focus, proving it's reachable by keyboard in page order. */
async function tabTo(page: Page, target: Locator, max = 80) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error(`Couldn't reach ${target} with Tab`);
}

/** The focused element shows a visible focus ring. */
async function expectFocusRing(target: Locator) {
  const outline = await target.evaluate((el) => {
    const s = getComputedStyle(el);
    return { style: s.outlineStyle, width: parseFloat(s.outlineWidth), shadow: s.boxShadow };
  });
  expect(outline.style !== "none" && outline.width > 0 || outline.shadow !== "none").toBe(true);
}

test("keyboard only: Find workers → Shortlist → Record contact, with focus returned after the dialog", async ({ page }) => {
  const admin = await makeUser("admin");
  const workerName = uniqName("Keyboard Kim");
  await fixtureWorker(workerName, "Driver", "Tarlac City");
  await signIn(page, admin, "/workers/find");

  const skill = page.getByRole("button", { name: "Driver" });
  await tabTo(page, skill);
  await expectFocusRing(skill);
  await page.keyboard.press("Enter");
  const province = page.getByLabel("Province");
  await tabTo(page, province);
  await page.keyboard.type("Tarlac");
  const find = page.getByRole("button", { name: "Find workers" }).last();
  await tabTo(page, find);
  await page.keyboard.press("Enter");

  const shortlist = page.getByRole("row", { name: new RegExp(workerName) }).getByRole("button", { name: "Shortlist" });
  await expect(shortlist).toBeVisible();
  await tabTo(page, shortlist, 200);
  await expectFocusRing(shortlist);
  await page.keyboard.press("Enter");
  await expect(status(page, "This doesn’t reserve them.")).toBeVisible();
  const go = page.getByRole("button", { name: /Go to shortlist/ });
  await tabTo(page, go, 200);
  await page.keyboard.press("Enter");

  const record = page.getByRole("row", { name: new RegExp(workerName) }).getByRole("button", { name: "Record contact" });
  await expect(record).toBeVisible();
  await tabTo(page, record, 200);
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  // Focus moves into the dialog and stays there while tabbing.
  for (let i = 0; i < 12; i++) {
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Tab");
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(record).toBeFocused();

  // And the full save path by keyboard.
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Outcome").focus();
  await dialog.getByLabel("Outcome").selectOption("interested");
  await tabTo(page, dialog.getByRole("button", { name: "Save outcome" }), 20);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("row", { name: new RegExp(workerName) })).toContainText("Interested");
});

test("keyboard only: Contributor adds a worker", async ({ page }) => {
  const user = await makeUser("contributor");
  await signIn(page, user, "/workers/new");
  const name = uniqName("Typed Tess");
  await tabTo(page, page.getByLabel("Full name (required)"));
  await page.keyboard.type(name);
  // The main-skill dropdown: typing picks the option.
  await tabTo(page, page.getByLabel("Main skill"), 120);
  await page.keyboard.type("Welder");
  await expect(page.getByLabel("Main skill").locator("option:checked")).toHaveText("Welder");
  const save = page.getByRole("button", { name: /^Save worker|^Add worker/ }).first();
  await tabTo(page, save, 200);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name })).toBeVisible();
});

test("tab-return refresh is throttled to once per 15 seconds; Refresh always reloads", async ({ page }) => {
  const viewer = await makeUser("viewer");
  await page.clock.install();
  await signIn(page, viewer, "/workers");
  await expect(page.getByRole("region", { name: "Worker directory" })).toBeVisible();

  let loads = 0;
  page.on("request", (r) => { if (r.method() === "GET" && r.url().includes("/rest/v1/worker_directory")) loads++; });
  const tabReturn = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

  await page.clock.fastForward(5_000);
  await tabReturn();
  await page.waitForTimeout(500);
  expect(loads).toBe(0);

  await page.clock.fastForward(11_000);
  await tabReturn();
  await expect.poll(() => loads).toBeGreaterThan(0);

  const before = loads;
  await tabReturn();
  await page.waitForTimeout(500);
  expect(loads).toBe(before);

  await page.getByRole("button", { name: /^Refresh/ }).click();
  await expect.poll(() => loads).toBeGreaterThan(before);
});

test("closing or reloading the tab with an unsaved editor asks first", async ({ page }) => {
  const user = await makeUser("contributor");
  await signIn(page, user, "/workers/new");
  // A cancelled beforeunload event is what makes the browser show its leave-page warning.
  const leaveWarns = () => page.evaluate(() => {
    const e = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(e);
    return e.defaultPrevented;
  });
  expect(await leaveWarns()).toBe(false);
  await page.getByLabel("Full name (required)").fill("Half typed");
  expect(await leaveWarns()).toBe(true);
  // And the browser really asks when the tab is closed.
  const asked = new Promise<string>((resolve) => page.once("dialog", (d) => { resolve(d.type()); void d.accept(); }));
  await page.close({ runBeforeUnload: true });
  expect(await asked).toBe("beforeunload");
});

test("phone layout of Day 4 screens: no sideways scroll, popover fits", async ({ page }) => {
  const admin = await makeUser("admin");
  // A new account tells active Admins it's waiting, so the bell has an item.
  await makeUser("viewer");
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, admin, "/settings/access");
  for (const path of ["/settings/access", "/profile", "/reports", "/"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("Loading…")).toHaveCount(0);
    await expectNoSideScroll(page);
  }
  await page.getByRole("button", { name: /^Notifications/ }).click();
  const pop = page.getByRole("dialog", { name: "Notifications" });
  await expect(pop).toBeVisible();
  const box = (await pop.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(375);
  await expectNoSideScroll(page);
  await page.screenshot({ path: "test-screens/day4-phone-notifications.png" });
});

test("sidebar: highlights the current screen; on phones it's a drawer that traps nothing when closed", async ({ page }) => {
  const admin = await makeUser("admin", "Drawer Dana");
  await signIn(page, admin, "/workers");
  const menu = page.getByRole("complementary", { name: "Main menu" });
  await expect(menu.getByRole("link", { name: "Workers", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: /Your profile: Drawer Dana, Admin/ })).toBeVisible();

  await page.setViewportSize({ width: 375, height: 800 });
  const open = page.getByRole("button", { name: "Open menu" });
  await expect(open).toBeVisible();
  // Closed drawer: its links can't be reached.
  await expect(menu.getByRole("link", { name: "Reports" })).toBeHidden();
  await open.click();
  await expect(page.getByRole("button", { name: "Close menu" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu.getByRole("link", { name: "Reports" })).toBeHidden();
  await expect(open).toBeFocused();
  await open.click();
  await menu.getByRole("link", { name: "Reports" }).click();
  await expect(page).toHaveURL(/\/reports$/);
  await expect(menu.getByRole("link", { name: "Reports" })).toBeHidden();
  await expectNoSideScroll(page);
});
