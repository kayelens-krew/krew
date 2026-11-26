#!/usr/bin/env node
/**
 * Read-only check of the live site: one throwaway account per role signs in and opens
 * every screen, watching for page errors, failed requests and error notices. Nothing is
 * created or changed except the throwaway accounts, which are deleted at the end (they
 * are made so Admins aren't told someone is waiting for access).
 *
 *   KREW_SECRET_KEY=<sb_secret_ key> npm run check:live
 *   (The legacy service_role key was turned off on 2026-11-19 and is refused.)
 *
 * Optional: KREW_SITE (default https://kc-workforce.vercel.app),
 *           KREW_SUPABASE_URL (default the testing project), KREW_HEADED=1.
 * Never commit the key; pass it in the environment for one run.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "@playwright/test";

const SITE = process.env.KREW_SITE ?? "https://kc-workforce.vercel.app";
const SUPABASE_URL = process.env.KREW_SUPABASE_URL ?? "https://wuzutyxmpxkjurkxtreo.supabase.co";
const KEY = process.env.KREW_SECRET_KEY;
if (!KEY) {
  console.error("Set KREW_SECRET_KEY (the project's secret key) for this run.");
  process.exit(2);
}
const DOMAIN = "accounts.kayelens.internal";
const admin = createClient(SUPABASE_URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const SCREENS = [
  "/", "/workers", "/find", "/availability", "/applications", "/projects", "/assignments", "/reports",
  "/access", "/skills", "/profile", "/workers/import", "/workers/new", "/workers/parse", "/applications/new",
];
// Screens each role may open (src/lib/roles.ts); the rest must show "You don't have permission".
const ADMIN_ONLY = ["/access", "/skills", "/applications/new"];
const EDITORS_ONLY = ["/availability", "/workers/import", "/workers/new", "/workers/parse"];
const ALLOWED = {
  admin: SCREENS,
  contributor: SCREENS.filter((s) => !ADMIN_ONLY.includes(s)),
  owner: SCREENS.filter((s) => !ADMIN_ONLY.includes(s) && !EDITORS_ONLY.includes(s)),
  deployer: SCREENS.filter((s) => !ADMIN_ONLY.includes(s) && !EDITORS_ONLY.includes(s)),
  viewer: SCREENS.filter((s) => !ADMIN_ONLY.includes(s) && !EDITORS_ONLY.includes(s)),
};

const run = randomUUID().slice(0, 6);
const made = [];
const problems = [];
const note = (role, where, what) => problems.push(`${role} ${where}: ${what}`);

async function makeAccount(role) {
  const username = `zz-check-${role}-${run}`;
  const password = randomBytes(18).toString("base64url");
  const { data, error } = await admin.auth.admin.createUser({
    email: `${username}@${DOMAIN}`, password, email_confirm: true,
    // invite_id: the new-account trigger skips the "waiting for access" notice (0015).
    user_metadata: { display_name: `Live check ${role}`, invite_id: "live-check" },
  });
  if (error || !data.user) throw new Error(`Couldn't make the ${role} account: ${error?.message}`);
  made.push(data.user.id);
  const { error: pErr } = await admin.from("profiles").update({ role, active: true }).eq("id", data.user.id);
  if (pErr) throw new Error(`Couldn't set the ${role} role: ${pErr.message}`);
  return { username, password };
}

async function checkRole(browser, role) {
  const account = await makeAccount(role);
  const context = await browser.newContext();
  const page = await context.newPage();
  let where = "sign-in";
  page.on("pageerror", (e) => note(role, where, `page error: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !/favicon|Failed to load resource/.test(m.text())) note(role, where, `console: ${m.text().slice(0, 200)}`); });
  page.on("response", (r) => {
    const u = r.url();
    if (r.status() >= 400 && (u.startsWith(SUPABASE_URL) || u.startsWith(SITE))) note(role, where, `HTTP ${r.status()} ${r.request().method()} ${u.replace(SUPABASE_URL, "").split("?")[0]}`);
  });

  await page.goto(`${SITE}/sign-in`);
  await page.getByLabel("Username").fill(account.username);
  await page.getByLabel("Password").fill(account.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: /^Refresh/ }).waitFor({ timeout: 30_000 });

  const visit = async (path) => {
    where = path;
    await page.goto(`${SITE}${path}`);
    await page.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => note(role, path, "still loading after 30 s"));
    const denied = await page.getByText("You don’t have permission to open this page").isVisible();
    const allowed = ALLOWED[role].includes(path);
    if (allowed && denied) note(role, path, "should open but says no permission");
    if (!allowed && !denied && SCREENS.includes(path)) note(role, path, "should be blocked but opened");
    for (const alert of await page.locator(".k-notice-error, [role=alert]").allInnerTexts()) {
      if (alert.trim()) note(role, path, `error shown: ${alert.trim().slice(0, 160)}`);
    }
  };
  for (const path of SCREENS) await visit(path);

  // One worker profile and one project, if there are any (read-only).
  await visit("/workers");
  const worker = await page.locator('a[href^="/workers/"]:not([href$="/new"]):not([href$="/parse"]):not([href$="/import"])').first().getAttribute("href").catch(() => null);
  if (worker) await visit(worker);
  await visit("/projects");
  const project = await page.locator('a[href^="/projects/"]:not([href$="/new"])').first().getAttribute("href").catch(() => null);
  if (project) await visit(project);

  await context.close();
  console.log(`  ${role}: ${SCREENS.length + (worker ? 1 : 0) + (project ? 1 : 0)} screens`);
}

const browser = await chromium.launch({ headless: !process.env.KREW_HEADED });
try {
  console.log(`Live check of ${SITE}`);
  for (const role of ["admin", "contributor", "owner", "deployer", "viewer"]) await checkRole(browser, role);
} catch (e) {
  problems.push(`stopped: ${e instanceof Error ? e.message : String(e)}`);
} finally {
  await browser.close();
  for (const id of made) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) problems.push(`couldn't delete throwaway account ${id}: ${error.message}`);
  }
  console.log(`Deleted ${made.length} throwaway account(s).`);
}
if (problems.length) {
  console.log(`\n${problems.length} problem(s):`);
  for (const p of problems) console.log(`  - ${p}`);
  process.exitCode = 1;
} else {
  console.log("\nNo problems found.");
}
