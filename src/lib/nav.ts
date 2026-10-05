/**
 * Returns a same-app path to go to after sign-in, or "/" if the value could send the
 * user to another site (absolute URLs, protocol-relative "//", backslash tricks).
 */
export function safeNext(value: string | null | undefined): string {
  if (!value) return "/";
  let v: string;
  try {
    v = decodeURIComponent(value);
  } catch {
    return "/";
  }
  if (!v.startsWith("/") || v.startsWith("//") || v.includes("\\") || [...v].some((c) => c.charCodeAt(0) < 32)) return "/";
  if (/^\/sign-in(\/|\?|$)/.test(v)) return "/";
  return v;
}
