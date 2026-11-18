// Same rule as src/lib/invites.ts (parseEmailList); keep them together.
const EMAIL = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/i;

export function parseEmailList(input: string): { valid: string[]; invalid: string[] } {
  const valid: string[] = [];
  const invalid: string[] = [];
  // "Maria Cruz <maria@gmail.com>" → just the address; the name before it is dropped.
  const parts = input.replace(/(?:"[^"]*"\s*|[^,;\n<>"]*)<([^<>]*)>/g, ",$1,").split(/[\s,;]+/);
  for (const part of parts) {
    const v = part.trim().toLowerCase();
    if (!v) continue;
    if (!EMAIL.test(v)) { if (!invalid.includes(v)) invalid.push(v); continue; }
    if (!valid.includes(v)) valid.push(v);
  }
  return { valid, invalid };
}
