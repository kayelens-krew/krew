// Creates the first Admin on the linked cloud Supabase project. After that, the Admin
// gives access to everyone else in User access. Refuses to run once an active Admin exists.
//
// Usage (in a terminal, from the repo root, after `supabase login` and `supabase link`):
//   npm run create:admin
// Prompts for the username, name and password (never printed). Accounts use an internal
// address, <username>@accounts.kayelens.internal, which is also what you type to sign in.
// The secret key is fetched from your signed-in Supabase CLI and only held in memory.
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { createClient } from "@supabase/supabase-js";

export const AUTH_EMAIL_DOMAIN = "accounts.kayelens.internal";

const refFile = new URL("../supabase/.temp/project-ref", import.meta.url);
if (!existsSync(refFile)) {
  console.error("No linked project. Run `supabase link --project-ref <ref>` first.");
  process.exit(1);
}
const ref = readFileSync(refFile, "utf8").trim();
// kc-kova belongs to another app and must never be touched from here.
if (ref === "rhzqdtgruhpdhopkksuf") {
  console.error("The linked project is kc-kova, which isn't this app. Link kayelens-workforce instead.");
  process.exit(1);
}
const url = `https://${ref}.supabase.co`;

let key;
try {
  // --reveal: without it the CLI masks secret keys. Only the new sb_secret_ key is used,
  // so the legacy JWT keys can stay disabled.
  const keys = JSON.parse(execSync(`supabase projects api-keys --project-ref ${ref} --reveal -o json`, {
    encoding: "utf8", stdio: ["ignore", "pipe", "ignore"],
  }));
  key = keys.map((k) => k.api_key).find((k) => typeof k === "string" && /^sb_secret_[A-Za-z0-9_-]+$/.test(k));
} catch {
  // Falls through to the message below.
}
if (!key) {
  console.error("Couldn't get the project's secret key from the Supabase CLI. Run `supabase login` with the account that owns the project.");
  process.exit(1);
}

const rl = createInterface({ input: process.stdin, output: process.stdout });
const lines = rl[Symbol.asyncIterator]();
let hidden = false;
// Echo nothing while a password is typed.
rl._writeToOutput = (text) => {
  if (!hidden) rl.output.write(text);
  else if (text.includes("\n")) rl.output.write("\n");
};
async function ask(question, { secret = false } = {}) {
  process.stdout.write(question);
  hidden = secret;
  const { value } = await lines.next();
  hidden = false;
  return value ?? "";
}
function fail(message) {
  console.error(message);
  rl.close();
  process.exit(1);
}

const admin = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });

const { data: admins, error: readError } = await admin.from("profiles").select("id").eq("role", "admin").eq("active", true).limit(1);
if (readError) fail(`Couldn't read accounts: ${readError.message}`);
if (admins.length) fail("An active Admin already exists. Add everyone else in User access instead.");

console.log(`Creating the first Admin on ${url}\n`);
const username = (await ask("Username (letters, numbers, . _ -): ")).trim().toLowerCase();
if (!/^[a-z0-9._-]{2,40}$/.test(username)) fail("Use 2–40 letters, numbers, dots, underscores or hyphens.");
const name = (await ask("Display name: ")).trim();
if (!name) fail("The name can't be blank.");
console.log("Password: at least 8 characters, and not containing the username.");
const password = await ask("Password: ", { secret: true });
if (password.length < 8) fail("Use at least 8 characters.");
if (password.toLowerCase().includes(username)) fail("The password can't contain the username.");
if ((await ask("Repeat password: ", { secret: true })) !== password) fail("The passwords don't match.");
const email = `${username}@${AUTH_EMAIL_DOMAIN}`;
if ((await ask(`Create Admin ${email} (${name})? Type yes: `)).trim().toLowerCase() !== "yes") fail("Cancelled.");
rl.close();

const { data: created, error: createError } = await admin.auth.admin.createUser({
  email, password, email_confirm: true, user_metadata: { display_name: name },
});
if (createError || !created.user) fail(`Couldn't create the sign-in user: ${createError?.message}`);

// The profile row is created by the database trigger; give it Admin access.
const { error: updateError } = await admin.from("profiles")
  .update({ role: "admin", active: true, display_name: name }).eq("id", created.user.id);
if (updateError) {
  await admin.auth.admin.deleteUser(created.user.id);
  fail(`Couldn't make the account an Admin: ${updateError.message}`);
}

console.log(`\nCreated Admin ${email}.`);
console.log("Sign in at https://kayelens-workforce.vercel.app with that address and your password.");
