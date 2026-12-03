import { expect, test } from "@playwright/test";
import { expectNoSideScroll, fixtureWorker, makeUser, signIn, uniqName } from "./fixtures";
import { addDays, dayLabels, mondayOf } from "../../src/features/workers/weekDates";

const manilaToday = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);

test("a Contributor plans a worker's week with one tap per day, copies it, and Find workers shows it", async ({ page }) => {
  const contributor = await makeUser("contributor");
  const name = uniqName("Week Wilma");
  await fixtureWorker(name, "Welder");
  const monday = mondayOf(manilaToday());
  const wed = addDays(monday, 2);
  const cell = (day: string) => {
    const { weekday, date } = dayLabels(day);
    return page.getByRole("button", { name: new RegExp(`^${name}, ${weekday} ${date}:`) });
  };

  await signIn(page, contributor, "/workers/availability");
  await page.getByRole("tab", { name: "Week plan" }).click();
  await expect(page).toHaveURL(/view=week/);
  // The address changes before the tab renders (React Router's transition). Both tabs have a
  // Name box, and typing into the old one's would switch back, so wait for the week plan itself.
  await expect(page.getByRole("list", { name: "What the colours mean" })).toBeVisible();
  await page.getByLabel("Name").fill(name);

  // One tap each: not set → Free → Busy. Each tap saves; no Save button.
  await expect(cell(monday)).toHaveAccessibleName(/not set/);
  await cell(monday).click();
  await expect(cell(monday)).toHaveText("Free");
  await expect(page.getByRole("status").filter({ hasText: `Saved: ${name}, Mon: Free.` })).toBeAttached();
  await cell(wed).click();
  await cell(wed).click();
  await expect(cell(wed)).toHaveText("Busy");
  await expect(page.getByRole("status").filter({ hasText: `Saved: ${name}, Wed: Busy.` })).toBeAttached();

  // Still there after a reload.
  await page.reload();
  await expect(cell(monday)).toHaveText("Free");
  await expect(cell(wed)).toHaveText("Busy");

  // Next week starts empty; Copy last week fills it.
  await page.getByRole("button", { name: "Next week" }).click();
  await expect(cell(addDays(monday, 7))).toHaveText("–");
  await page.getByRole("button", { name: "Copy last week" }).click();
  await expect(page.getByText(/Copied \d+ days? from last week/)).toBeVisible();
  await expect(cell(addDays(monday, 7))).toHaveText("Free");
  await expect(cell(addDays(wed, 7))).toHaveText("Busy");

  // Find workers flags Busy on the start day.
  await page.goto(`/workers/find?skills=&start=${wed}`);
  await page.getByRole("button", { name: "Welder" }).click();
  await page.getByLabel("Start date (required)").fill(wed);
  await page.getByRole("button", { name: "Find workers" }).last().click();
  const why = page.getByRole("row", { name: new RegExp(name) }).getByRole("list", { name: "Why they fit" });
  await expect(why.getByRole("listitem").filter({ hasText: "Busy on Wed" })).toContainText("Check:");
});

test("the week plan fits a phone: the grid scrolls inside its panel, not the page", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const contributor = await makeUser("contributor");
  await signIn(page, contributor, "/workers/availability?view=week");
  await expect(page.getByRole("table")).toBeVisible();
  await expectNoSideScroll(page);
});
