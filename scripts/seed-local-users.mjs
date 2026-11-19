// Creates FICTIONAL local test accounts (admin, contributor, viewer, owner, deployer) and a
// demo project with open worker requests on the LOCAL Supabase stack only. The password comes from LOCAL_TEST_PASSWORD so nothing secret is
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
  { username: "owner", name: "Oscar Owner", role: "owner" },
  { username: "deployer", name: "Dina Deployer", role: "deployer" },
].map((a) => ({ ...a, email: `${a.username}@accounts.kayelens.internal` }));

const { data: existing, error: listError } = await service.auth.admin.listUsers({ perPage: 1000 });
if (listError) throw listError;

const ids = {};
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
  ids[a.role] = user.id;
  console.log(`${a.role.padEnd(12)} ${a.username}`);
}

// A demo project so the owner and Deployer have something to work on: Oscar owns it,
// Dina deploys to it, and it has open worker requests. Safe to run again.
const must = (res) => { if (res.error) throw res.error; return res.data; };
const demoName = "Demo Site — Bacolod Warehouse";
let demo = must(await service.from("projects").select("id").eq("name", demoName).maybeSingle());
if (!demo) {
  demo = must(await service.from("projects").insert({
    name: demoName, status: "active", site_city: "Bacolod City", site_province: "Negros Occidental", owner_id: ids.owner,
  }).select("id").single());
} else {
  must(await service.from("projects").update({ owner_id: ids.owner }).eq("id", demo.id));
}
must(await service.from("project_deployers")
  .upsert({ project_id: demo.id, user_id: ids.deployer }, { onConflict: "project_id,user_id", ignoreDuplicates: true }));
const skills = must(await service.from("skills").select("id, label").in("label", ["Mason", "Carpenter"]));
const want = { Mason: 3, Carpenter: 2 };
for (const s of skills) {
  must(await service.from("project_requirements")
    .upsert({ project_id: demo.id, skill_id: s.id, headcount: want[s.label] }, { onConflict: "project_id,skill_id", ignoreDuplicates: true }));
}
console.log(`project      ${demoName} (owner: owner, Deployer: deployer, needs ${skills.map((s) => `${want[s.label]} × ${s.label}`).join(", ")})`);
console.log("Done. Sign in at http://localhost:5173 with a username above and the password you set.");
