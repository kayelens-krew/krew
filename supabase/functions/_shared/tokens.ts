// One-time links: a random 32-byte token goes in the email; only its sha256 is stored,
// so a leaked table can't be turned back into working links.

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export async function hashToken(raw: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** A fresh link token and the hash to store for it. */
export async function newToken() {
  const raw = base64url(crypto.getRandomValues(new Uint8Array(32)));
  return { raw, hash: await hashToken(raw) };
}

export const expiresIn = (ms: number) => new Date(Date.now() + ms).toISOString();
