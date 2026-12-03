// Shared by the cloud account scripts (create-admin.mjs, reset-admin-password.mjs): a
// service client for the linked cloud project and hidden-input prompts. The secret key is
// fetched from your signed-in Supabase CLI and only held in memory.
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { createClient } from "@supabase/supabase-js";

export const AUTH_EMAIL_DOMAIN = "accounts.kayelens.internal";

function stop(message) {
  console.error(message);
  process.exit(1);
}

/** The linked project's URL and a service client. Refuses kc-kova. */
export function cloudAdmin() {
  const refFile = new URL("../supabase/.temp/project-ref", import.meta.url);
  if (!existsSync(refFile)) stop("No linked project. Run `supabase link --project-ref <ref>` first.");
  const ref = readFileSync(refFile, "utf8").trim();
  // kc-kova belongs to another app and must never be touched from here.
  if (ref === "rhzqdtgruhpdhopkksuf") stop("The linked project is kc-kova, which isn't this app. Link kayelens-workforce instead.");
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
  if (!key) stop("Couldn't get the project's secret key from the Supabase CLI. Run `supabase login` with the account that owns the project.");

  return { url, admin: createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } }) };
}

/** Terminal prompts; `secret: true` echoes nothing while a password is typed. */
export function prompter() {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const lines = rl[Symbol.asyncIterator]();
  let hidden = false;
  rl._writeToOutput = (text) => {
    if (!hidden) rl.output.write(text);
    else if (text.includes("\n")) rl.output.write("\n");
  };
  return {
    async ask(question, { secret = false } = {}) {
      process.stdout.write(question);
      hidden = secret;
      const { value } = await lines.next();
      hidden = false;
      return value ?? "";
    },
    close: () => rl.close(),
    fail(message) {
      rl.close();
      stop(message);
    },
  };
}

/** Asks for a new password twice, with the same rules as the app (8+, not the username). */
export async function askNewPassword({ ask, fail }, username) {
  console.log("Password: at least 8 characters, and not containing the username.");
  const password = await ask("Password: ", { secret: true });
  if (password.length < 8) fail("Use at least 8 characters.");
  if (password.toLowerCase().includes(username)) fail("The password can't contain the username.");
  if ((await ask("Repeat password: ", { secret: true })) !== password) fail("The passwords don't match.");
  return password;
}
