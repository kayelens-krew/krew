import { expect, test } from "@playwright/test";
import { expectNoSideScroll, makeUser, signIn, uniqName } from "./fixtures";
import { service } from "../db/helpers";

const phone = () => `0917${String(Math.floor(1_000_000 + Math.random() * 8_999_999))}`;

test("Admin posts an apply link; a worker applies from their phone with no account; it arrives as New", async ({ page, browser }) => {
  const admin = await makeUser("admin");
  const label = uniqName("Facebook post");
  await signIn(page, admin, "/applications");
  await page.getByRole("link", { name: "Apply links" }).click();
  await page.getByLabel("Name for this link").fill(label);
  await page.getByRole("button", { name: "Make link" }).click();
  await expect(page.getByText(/Link made/)).toBeVisible();
  const url = await page.getByLabel(`Link for ${label}`).inputValue();
  expect(url).toMatch(/\/apply\/[0-9a-f]{32}$/);

  // The worker: a fresh phone-sized browser, never signed in.
  const ctx = await browser.newContext({ viewport: { width: 375, height: 760 } });
  const w = await ctx.newPage();
  await w.goto(url);
  await expect(w.getByRole("heading", { name: /Mag-apply/ })).toBeVisible();
  await expectNoSideScroll(w);
  // Missing answers are pointed out, in Filipino and English.
  await w.getByRole("button", { name: /Ipadala/ }).click();
  await expect(w.getByText("Ilagay ang buong pangalan mo. Enter your full name.")).toBeVisible();
  const name = uniqName("Pedro Penduko");
  await w.getByLabel(/Buong pangalan/).fill(name);
  await w.getByLabel("Mobile number").fill(phone());
  await w.getByLabel("Province").selectOption("Tarlac");
  await w.getByLabel("City o bayan").fill("Capas");
  await w.getByLabel(/^Trabaho/).first().selectOption({ label: "Mason" });
  await w.getByLabel(/Ilang taon/).first().fill("6");
  await w.getByRole("button", { name: /Add another skill/ }).click();
  await w.getByLabel(/^Trabaho 2/).selectOption({ label: "Carpenter" });
  await w.getByLabel(/Ilang taon/).nth(1).fill("3");
  await w.getByRole("button", { name: /Ipadala/ }).click();
  await expect(w.getByRole("heading", { name: /Salamat/ })).toBeVisible();
  await ctx.close();

  const { data } = await service.from("applications").select("id, status, city, province, skill_years, experience_years").eq("full_name", name).single();
  expect(data).toMatchObject({ status: "new", city: "Capas", province: "Tarlac", experience_years: 6 });
  expect(Object.values(data!.skill_years).map(Number).sort()).toEqual([3, 6]); // years per skill; the longest is overall
  await page.goto(`/applications/${data!.id}`);
  await expect(page.getByText("Mason · 6 yrs")).toBeVisible();
  await page.goto(`/applications/${data!.id}`);
  await expect(page.getByText(`Apply link “${label}”`)).toBeVisible();

  // Turned off, the link stops taking applications.
  await page.goto("/applications/links");
  const row = page.getByRole("listitem").filter({ hasText: label });
  await row.getByRole("button", { name: "Turn off" }).click();
  await expect(row.getByText("Off", { exact: true })).toBeVisible();
  const ctx2 = await browser.newContext();
  const w2 = await ctx2.newPage();
  await w2.goto(url);
  await expect(w2.getByRole("heading", { name: /Sarado na/ })).toBeVisible();
  await ctx2.close();
});
