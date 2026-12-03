#!/usr/bin/env node
/**
 * Production deploy to Netlify: `npm run deploy`.
 *
 * Each production deploy costs 15 of the Free plan's 300 monthly credits, so this
 * refuses to deploy anything that isn't a clean, up-to-date master, and checks the
 * build before uploading it. Needs `npx netlify-cli login` and `npx netlify-cli link`
 * once per machine (the link is kept in the git-ignored .netlify/ folder).
 *
 * The build runs through `netlify build`, which injects the site's env vars
 * (VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY). Vite lets those win over
 * .env.local, and the check below stops a bundle that still points at the local stack.
 */
import { execSync, spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const fail = (message) => {
  console.error(`\nNot deployed: ${message}`);
  process.exit(1);
};
const git = (args) => execSync(`git ${args}`, { encoding: "utf8" }).trim();
const run = (args) => {
  const result = spawnSync("npx", ["--yes", "netlify-cli", ...args], { stdio: "inherit", shell: true });
  if (result.status !== 0) fail(`netlify ${args[0]} failed.`);
};

// 1. Only a clean master that matches GitHub.
if (git("rev-parse --abbrev-ref HEAD") !== "master") fail("check out master first.");
if (git("status --porcelain --untracked-files=no")) fail("master has uncommitted changes.");
git("fetch origin master --quiet");
if (git("rev-parse HEAD") !== git("rev-parse origin/master")) fail("master isn't the same as origin/master; pull or push first.");

// 2. Build with the site's env vars.
run(["build", "--context", "production"]);

// 3. The bundle must point at the cloud project and hold no secret.
const assets = join("dist", "assets");
const js = readdirSync(assets)
  .filter((name) => name.endsWith(".js"))
  .map((name) => readFileSync(join(assets, name), "utf8"))
  .join("\n");
// Patterns match real values only: React Router and supabase-js mention localhost and "sb_secret_".
if (!/https:\/\/[a-z0-9]{20}\.supabase\.co/.test(js)) fail("the build has no cloud Supabase URL. Check the site's env vars.");
const bad = [
  [/(127\.0\.0\.1|localhost):5532\d/, "the local Supabase stack's URL"],
  [/sb_secret_[A-Za-z0-9_-]{8,}/, "a secret key"],
  [/eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}/, "a JWT key"],
];
for (const [pattern, what] of bad) {
  if (pattern.test(js)) fail(`the build contains ${what}. It must use the cloud URL and the publishable key only.`);
}

// 4. Upload the checked files as-is.
run(["deploy", "--prod", "--dir", "dist", "--no-build", "--message", `master ${git("rev-parse --short HEAD")}`]);
console.log("\nDeployed. Record the commit in docs/progress.md → Current state.");
