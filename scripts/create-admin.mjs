// Creates the first Admin on the linked cloud Supabase project. After that, the Admin
// gives access to everyone else in User access. Refuses to run once an active Admin exists.
//
// Usage (in a terminal, from the repo root, after `supabase login` and `supabase link`):
//   npm run create:admin
// Prompts for the username, name and password (never printed). People sign in with the
// username only; Supabase stores it as <username>@accounts.kayelens.internal.
import { AUTH_EMAIL_DOMAIN, askNewPassword, cloudAdmin, prompter } from "./cloud-admin.mjs";

const { url, admin } = cloudAdmin();
const prompt = prompter();
const { ask, fail } = prompt;

const { data: admins, error: readError } = await admin.from("profiles").select("id").eq("role", "admin").eq("active", true).limit(1);
if (readError) fail(`Couldn't read accounts: ${readError.message}`);
if (admins.length) fail("An active Admin already exists. Add everyone else in User access instead.");

console.log(`Creating the first Admin on ${url}\n`);
const username = (await ask("Username (letters, numbers, . _ -): ")).trim().toLowerCase();
if (!/^[a-z0-9._-]{2,40}$/.test(username)) fail("Use 2–40 letters, numbers, dots, underscores or hyphens.");
const name = (await ask("Display name: ")).trim();
if (!name) fail("The name can't be blank.");
const password = await askNewPassword(prompt, username);
const email = `${username}@${AUTH_EMAIL_DOMAIN}`;
if ((await ask(`Create Admin ${email} (${name})? Type yes: `)).trim().toLowerCase() !== "yes") fail("Cancelled.");
prompt.close();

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

console.log(`\nCreated Admin "${username}".`);
console.log("Sign in at https://kc-krew.netlify.app with that username and your password.");
