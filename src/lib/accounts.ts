/**
 * People sign in with a username only. Supabase Auth still needs an email-shaped login,
 * so each username maps to an internal address nobody types or receives mail at.
 * scripts/create-admin.mjs uses the same domain and username rule.
 */
export const AUTH_EMAIL_DOMAIN = "accounts.kayelens.internal";
const USERNAME = /^[a-z0-9._-]{2,40}$/;

/** Why a typed username can't be used, or null when it's fine. */
export function usernameError(input: string): string | null {
  const v = input.trim();
  if (!v) return "Enter your username.";
  if (v.includes("@")) return "Sign in with your username, not an email address.";
  if (!USERNAME.test(v.toLowerCase())) return "Usernames use only letters, numbers, dots, underscores or hyphens.";
  return null;
}

/** "Maria" → "maria@accounts.kayelens.internal". Call only after usernameError returns null. */
export function usernameToAuthEmail(input: string): string {
  return `${input.trim().toLowerCase()}@${AUTH_EMAIL_DOMAIN}`;
}

/** The username behind an account's internal address. */
export function accountLabel(email: string): string {
  const suffix = `@${AUTH_EMAIL_DOMAIN}`;
  return email.toLowerCase().endsWith(suffix) ? email.slice(0, -suffix.length) : email;
}
