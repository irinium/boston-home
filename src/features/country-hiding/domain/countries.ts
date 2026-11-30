/** Countries whose searchers must not see the listing, as ISO 3166-1 alpha-2 codes. */
export const MAX_HIDDEN_COUNTRIES = 30;

const CODE = /^[A-Z]{2}$/;

export type ParsedCodes = { codes: string[]; invalid: string[] };

/** Reads "ru, by;UA" into codes: upper case, no duplicates, invalid entries reported apart. */
export function parseCountryCodes(text: string): ParsedCodes {
  const parts = text
    .split(/[\s,;]+/)
    .map((p) => p.trim().toUpperCase())
    .filter(Boolean);
  const codes: string[] = [];
  const invalid: string[] = [];
  for (const part of parts) {
    if (!CODE.test(part)) invalid.push(part);
    else if (!codes.includes(part)) codes.push(part);
  }
  return { codes, invalid };
}

/** Adds codes to a list, keeping order, without duplicates and within the limit. */
export function addCodes(current: readonly string[], more: readonly string[]): string[] {
  const next = [...current];
  for (const code of more) if (!next.includes(code) && next.length < MAX_HIDDEN_COUNTRIES) next.push(code);
  return next;
}

export const removeCode = (current: readonly string[], code: string) => current.filter((c) => c !== code);

export const sameCodes = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && [...a].sort().join() === [...b].sort().join();
