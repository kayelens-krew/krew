#!/usr/bin/env node
/**
 * Fallback production deploy from this PC: `npm run deploy`. The usual way is pushing
 * master to the `release` branch, which Netlify builds (docs/deployment.md).
 *
 * Each production deploy costs 15 of the Free plan's 300 monthly credits, so this refuses
 * anything that isn't a clean master matching GitHub. Needs `npx netlify-cli login` and
 * `npx netlify-cli link` once per machine (kept in the git-ignored .netlify/ folder).
 *
 * `netlify build` runs netlify.toml's build command with the site's env vars, which Vite
 * prefers over .env.local; that command ends with scripts/check-bundle.mjs.
 */
import { execSync, spawnSync } from "node:child_process";

const fail = (message) => {
  console.error(`\nNot deployed: ${message}`);
  process.exit(1);
};
const git = (args) => execSync(`git ${args}`, { encoding: "utf8" }).trim();
const run = (args) => {
  const result = spawnSync("npx", ["--yes", "netlify-cli", ...args], { stdio: "inherit", shell: true });
  if (result.status !== 0) fail(`netlify ${args[0]} failed.`);
};

if (git("rev-parse --abbrev-ref HEAD") !== "master") fail("check out master first.");
if (git("status --porcelain --untracked-files=no")) fail("master has uncommitted changes.");
git("fetch origin master --quiet");
if (git("rev-parse HEAD") !== git("rev-parse origin/master")) fail("master isn't the same as origin/master; pull or push first.");

run(["build", "--context", "production"]);
run(["deploy", "--prod", "--dir", "dist", "--no-build", "--message", `master ${git("rev-parse --short HEAD")}`]);
console.log("\nDeployed. Record the commit in docs/progress.md → Current state.");
