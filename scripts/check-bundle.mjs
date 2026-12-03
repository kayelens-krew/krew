#!/usr/bin/env node
/**
 * Runs after `vite build` on every Netlify build (see netlify.toml) and in `npm run deploy`.
 * Fails the build when dist/ points at the local Supabase stack, has no cloud Supabase URL,
 * or holds a secret or JWT key, so a wrong env var can't go live.
 * The patterns match real values only: React Router and supabase-js mention localhost and "sb_secret_".
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const assets = join("dist", "assets");
const js = readdirSync(assets)
  .filter((name) => name.endsWith(".js"))
  .map((name) => readFileSync(join(assets, name), "utf8"))
  .join("\n");

const problems = [];
if (!/https:\/\/[a-z0-9]{20}\.supabase\.co/.test(js)) problems.push("no cloud Supabase URL (check VITE_SUPABASE_URL)");
for (const [pattern, what] of [
  [/(127\.0\.0\.1|localhost):5532\d/, "the local Supabase stack's URL"],
  [/sb_secret_[A-Za-z0-9_-]{8,}/, "a secret key"],
  [/eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}/, "a JWT key"],
]) {
  if (pattern.test(js)) problems.push(`contains ${what}`);
}

if (problems.length) {
  console.error(`Bundle check failed: ${problems.join("; ")}. Use the cloud URL and the publishable key only.`);
  process.exit(1);
}
console.log("Bundle check passed: cloud Supabase URL, no local URL, no secret key.");
