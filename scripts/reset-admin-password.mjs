// Sets a new password for an Admin on the linked cloud Supabase project, for when no
// Admin can sign in (no email on the account for Forgot your password?, and no other
// Admin to use Set password). Only Admin accounts; everyone else is reset in User access.
//
// Usage (in a terminal, from the repo root, after `supabase login` and `supabase link`):
//   npm run reset:admin-password
// Prompts for the username and the new password (never printed). Signs the account out
// everywhere, like Set password does.
import { AUTH_EMAIL_DOMAIN, askNewPassword, cloudAdmin, prompter } from "./cloud-admin.mjs";

const { url, admin } = cloudAdmin();
const prompt = prompter();
const { ask, fail } = prompt;

console.log(`Resetting an Admin's password on ${url}\n`);
const username = (await ask("Admin username [admin]: ")).trim().toLowerCase() || "admin";
const email = `${username}@${AUTH_EMAIL_DOMAIN}`;

// Find the sign-in user by its username address.
let user;
for (let page = 1; !user; page++) {
  const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
  if (error) fail(`Couldn't read accounts: ${error.message}`);
  user = data.users.find((u) => u.email?.toLowerCase() === email);
  if (data.users.length < 1000) break;
}
if (!user) fail(`There's no account "${username}".`);

const { data: profile, error: profileError } = await admin.from("profiles").select("role, active, display_name").eq("id", user.id).single();
if (profileError) fail(`Couldn't read the account: ${profileError.message}`);
if (profile.role !== "admin") fail(`"${username}" isn't an Admin. Reset other accounts from User access → Set password.`);
console.log(`Found ${profile.display_name ?? username} (Admin${profile.active ? "" : ", suspended"}).`);

const password = await askNewPassword(prompt, username);
if ((await ask(`Set a new password for ${username}? Type yes: `)).trim().toLowerCase() !== "yes") fail("Cancelled.");
prompt.close();

const { error: updateError } = await admin.auth.admin.updateUserById(user.id, { password });
if (updateError) fail(`Couldn't set the password: ${updateError.message}`);
// Sign them out everywhere: devices still using the old password lose access now (0016).
const { error: endError } = await admin.rpc("end_user_sessions", { p_user_id: user.id });
if (endError) console.error(`Password set, but signing out other devices failed: ${endError.message}`);

console.log(`\nNew password set for "${username}".`);
if (!profile.active) console.log("The account is suspended; it still can't sign in until it's reactivated.");
console.log("Sign in at https://kc-krew.netlify.app with that username and the new password.");
