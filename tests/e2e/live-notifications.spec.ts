import { expect, test } from "@playwright/test";
import { anonClient } from "../db/helpers";
import { makeUser, signIn, uniqName } from "./fixtures";

test("the bell updates live when someone else makes a change, without a refresh", async ({ page }) => {
  const viewer = await makeUser("viewer");
  const admin = await makeUser("admin", "Live Admin");
  await signIn(page, viewer);

  // Read the current unread count (other tests may be creating notifications too).
  const bell = page.getByRole("button", { name: /^Notifications/ });
  await expect(bell).toBeVisible();
  const unread = async () => Number(/(\d+) unread/.exec((await bell.getAttribute("aria-label")) ?? "")?.[1] ?? 0);
  const before = await unread();
  // Give Realtime a moment to finish subscribing before the change happens.
  await page.waitForTimeout(1500);

  const client = anonClient();
  await client.auth.signInWithPassword({ email: admin.email, password: admin.password });
  const name = uniqName("Live Bell Site");
  const { error } = await client.from("projects").insert({ name, status: "active" });
  expect(error).toBeNull();

  // No reload, no Refresh click: the count rises on its own.
  await expect.poll(unread, { timeout: 10_000 }).toBeGreaterThan(before);
  await bell.click();
  await expect(page.getByRole("dialog", { name: "Notifications" })
    .getByRole("button", { name: new RegExp(`Created project ${name}`) })).toContainText("Live Admin");
});
