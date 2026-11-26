#!/usr/bin/env node
// Documentation check (npm run check:docs). No dependencies; run from the repo root.
// Fails when docs drift from the code in ways a script can see:
//   - a required doc is missing
//   - a relative link or #anchor in a Markdown file doesn't resolve
//   - a migration isn't listed in docs/database.md
//   - a public SQL function with an execute grant, or an Edge Function, isn't in docs/api.md
//   - a ```mermaid block doesn't start with a known diagram type
//   - CHANGELOG.md has no "## Unreleased" section
//   - a tracked file looks like it holds a secret
// It can't tell whether the prose is still true; that's the reviewer's job (AGENTS.md).
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const problems = [];
const fail = (msg) => problems.push(msg);
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const exists = (p) => fs.existsSync(path.join(root, p));

const REQUIRED = [
  "README.md", "AGENTS.md", "CHANGELOG.md",
  "docs/README.md", "docs/architecture.md", "docs/database.md", "docs/api.md",
  "docs/deployment.md", "docs/testing.md", "docs/troubleshooting.md", "docs/known-issues.md",
  "docs/handover.md", "docs/prd.md", "docs/user-guide.md", "docs/design.md", "docs/rules.md",
  "docs/memory.md", "docs/progress.md",
];
for (const f of REQUIRED) if (!exists(f)) fail(`Missing required doc: ${f}`);

// Files Git knows about (tracked, or new and not ignored).
const files = execSync("git ls-files --cached --others --exclude-standard", { encoding: "utf8" })
  .split(/\r?\n/).filter((f) => f && exists(f));
const markdown = files.filter((f) => f.endsWith(".md"));

// ---- Links and anchors -----------------------------------------------------
/** GitHub's heading anchor: lowercase, drop punctuation, spaces to hyphens. */
const slug = (h) => h.trim().toLowerCase()
  .replace(/<[^>]+>/g, "")
  .replace(/[`*_~]|\[|\]|\([^)]*\)/g, (m) => (m.startsWith("(") ? "" : ""))
  .replace(/[^\p{L}\p{M}\p{N}\- ]/gu, "")
  .replace(/ /g, "-");

const anchorCache = new Map();
function anchorsOf(file) {
  if (anchorCache.has(file)) return anchorCache.get(file);
  const seen = new Map();
  const set = new Set();
  let inFence = false;
  for (const line of read(file).split(/\r?\n/)) {
    if (/^\s*```/.test(line)) { inFence = !inFence; continue; }
    const m = !inFence && line.match(/^#{1,6}\s+(.*)$/);
    if (!m) continue;
    const base = slug(m[1]);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    set.add(n ? `${base}-${n}` : base);
  }
  anchorCache.set(file, set);
  return set;
}

/** Markdown text with fenced code blocks and inline code removed. */
const prose = (text) => text.replace(/^\s*```[\s\S]*?^\s*```/gm, "").replace(/`[^`\n]*`/g, "");

for (const file of markdown) {
  const text = prose(read(file));
  for (const m of text.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const target = m[1];
    if (/^(https?:|mailto:|tel:)/i.test(target)) continue;
    const [p, anchor] = target.split("#");
    const resolved = p ? path.posix.normalize(path.posix.join(path.posix.dirname(file), decodeURI(p))) : file;
    if (!exists(resolved)) { fail(`${file}: broken link → ${target}`); continue; }
    if (anchor && resolved.endsWith(".md") && !anchorsOf(resolved).has(anchor.toLowerCase())) {
      fail(`${file}: missing anchor → ${target}`);
    }
  }
}

// ---- Mermaid -----------------------------------------------------------------
const MERMAID = /^(flowchart|graph|sequenceDiagram|classDiagram|stateDiagram(-v2)?|erDiagram|gantt|pie|journey|gitGraph|mindmap|timeline|quadrantChart|requirementDiagram|C4Context)\b/;
for (const file of markdown) {
  for (const m of read(file).matchAll(/^\s*```mermaid\s*\r?\n([\s\S]*?)^\s*```/gm)) {
    const first = m[1].split(/\r?\n/).map((l) => l.trim()).find((l) => l && !l.startsWith("%%"));
    if (!first || !MERMAID.test(first)) fail(`${file}: mermaid block doesn't start with a diagram type ("${first ?? ""}")`);
    const body = m[1];
    // Braces are left out: erDiagram cardinality (||--o{) uses them unpaired.
    const opens = (body.match(/[[(]/g) ?? []).length;
    const closes = (body.match(/[\])]/g) ?? []).length;
    if (opens !== closes) fail(`${file}: mermaid block has unbalanced brackets (${opens} open, ${closes} close)`);
  }
}

// ---- Database and API coverage ---------------------------------------------
const databaseDoc = exists("docs/database.md") ? read("docs/database.md") : "";
const apiDoc = exists("docs/api.md") ? read("docs/api.md") : "";
const migrationDir = "supabase/migrations";
const migrations = exists(migrationDir) ? fs.readdirSync(path.join(root, migrationDir)).filter((f) => f.endsWith(".sql")).sort() : [];
for (const m of migrations) {
  if (!/^\d{4}_[a-z0-9_]+\.sql$/.test(m)) fail(`${migrationDir}/${m}: name should be NNNN_snake_case.sql`);
  if (!databaseDoc.includes(m)) fail(`docs/database.md doesn't list migration ${m}`);
}

const sql = migrations.map((m) => read(`${migrationDir}/${m}`)).join("\n").replace(/--[^\n]*/g, "");
const granted = new Set();
for (const g of sql.matchAll(/grant\s+execute\s+on\s+function\s+([\s\S]*?)\s+to\s+[^;]+;/gi)) {
  // Function names are followed by "("; argument types such as public.app_role aren't.
  for (const f of g[1].matchAll(/public\.([a-z0-9_]+)\s*\(/gi)) granted.add(f[1].toLowerCase());
}
for (const fn of [...granted].sort()) {
  if (!new RegExp(`\\b${fn}\\b`).test(apiDoc)) fail(`docs/api.md doesn't mention public function ${fn}`);
}

const fnDir = "supabase/functions";
if (exists(fnDir)) {
  for (const d of fs.readdirSync(path.join(root, fnDir), { withFileTypes: true })) {
    if (!d.isDirectory() || d.name.startsWith("_")) continue;
    if (!apiDoc.includes(`\`${d.name}\``)) fail(`docs/api.md doesn't document Edge Function ${d.name}`);
  }
}

// ---- Changelog ---------------------------------------------------------------
if (exists("CHANGELOG.md") && !/^## Unreleased\s*$/m.test(read("CHANGELOG.md"))) fail("CHANGELOG.md has no '## Unreleased' section");

// ---- Secrets -----------------------------------------------------------------
const SECRET_PATTERNS = [
  ["Supabase secret key", /sb_secret_[A-Za-z0-9_-]{16,}/],
  ["JWT (e.g. a legacy anon/service_role key)", /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  ["private key", /-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/],
  ["SMTP password", /SMTP_PASS\s*=\s*(?!<)[^\s"'`<]{6,}/],
  ["Postgres URL with a password", /postgres(ql)?:\/\/[^:\s/]+:(?!postgres@)[^@\s]{6,}@(?!127\.0\.0\.1|localhost)/],
];
const BINARY = /\.(png|jpe?g|gif|webp|ico|woff2?|ttf|pdf|pptx|zip)$/i;
for (const f of files) {
  if (BINARY.test(f) || f === "package-lock.json") continue;
  const text = read(f);
  for (const [label, re] of SECRET_PATTERNS) {
    const m = text.match(re);
    if (m) {
      const line = text.slice(0, m.index).split("\n").length;
      fail(`${f}:${line}: looks like a ${label}. Remove it and rotate it if it was real`);
    }
  }
}

// ---- Report ------------------------------------------------------------------
if (problems.length) {
  console.error(`Documentation check: ${problems.length} problem(s)\n`);
  for (const p of problems) console.error(`  - ${p}`);
  console.error("\nSee AGENTS.md → Documentation and Code Quality Maintenance Rules.");
  process.exit(1);
}
console.log(`Documentation check passed: ${markdown.length} Markdown files, ${migrations.length} migrations, ${granted.size} public functions, ${files.length} files scanned for secrets.`);
