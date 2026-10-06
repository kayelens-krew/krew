/** Accounts use internal addresses; scripts/create-admin.mjs uses the same domain. */
export const AUTH_EMAIL_DOMAIN = "accounts.kayelens.internal";

/** "maria" → "maria@accounts.kayelens.internal"; a full email address is used as typed. */
export function toSignInEmail(input: string): string {
  const v = input.trim().toLowerCase();
  if (!v || v.includes("@")) return v;
  return `${v}@${AUTH_EMAIL_DOMAIN}`;
}

/** What to show for an address: the username for internal accounts, otherwise the email. */
export function accountLabel(email: string): string {
  const suffix = `@${AUTH_EMAIL_DOMAIN}`;
  return email.toLowerCase().endsWith(suffix) ? email.slice(0, -suffix.length) : email;
}
