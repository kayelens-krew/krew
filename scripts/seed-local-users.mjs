// Creates three FICTIONAL local test accounts (admin, contributor, viewer) on the LOCAL
// Supabase stack only. The password comes from LOCAL_TEST_PASSWORD so nothing secret is
// committed. Usage (PowerShell):  $env:LOCAL_TEST_PASSWORD="choose-one"; npm run seed:users
import { execSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";

const password = process.env.LOCAL_TEST_PASSWORD;
if (!password || password.length < 8) {
  console.error("Set LOCAL_TEST_PASSWORD (8+ characters) first.");
  process.exit(1);
}

const env = {};
const status = execSync("supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
for (const line of status.split(/\r?\n/)) {
  const m = line.match(/^([A-Z_]+)="?(.*?)"?$/);
  if (m) env[m[1]] = m[2];
}
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(env.API_URL ?? "")) {
  console.error("Refusing to run: this script only targets a local Supabase stack.");
  process.exit(1);
}

const service = createClient(env.API_URL, env.SERVICE_ROLE_KEY || env.SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// People sign in with the username; Supabase stores it as an internal address.
const accounts = [
  { username: "admin", name: "Alma Admin", role: "admin" },
  { username: "contributor", name: "Carlo Contributor", role: "contributor" },
  { username: "viewer", name: "Vina Viewer", role: "viewer" },
].map((a) => ({ ...a, email: `${a.username}@accounts.kayelens.internal` }));

const { data: existing, error: listError } = await service.auth.admin.listUsers({ perPage: 1000 });
if (listError) throw listError;

for (const a of accounts) {
  let user = existing.users.find((u) => u.email === a.email);
  if (user) {
    const { error } = await service.auth.admin.updateUserById(user.id, { password });
    if (error) throw error;
  } else {
    const res = await service.auth.admin.createUser({
      email: a.email, password, email_confirm: true, user_metadata: { display_name: a.name },
    });
    if (res.error) throw res.error;
    user = res.data.user;
  }
  const { error } = await service.from("profiles")
    .update({ role: a.role, active: true, display_name: a.name }).eq("id", user.id);
  if (error) throw error;
  console.log(`${a.role.padEnd(12)} ${a.username}`);
}
console.log("Done. Sign in at http://localhost:5173 with a username above and the password you set.");
