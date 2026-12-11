import { COUNTRY_NAMES } from './names';

export type NameLanguage = 'en' | 'uk';

const nameIndex = (language: string) => (language.startsWith('uk') ? 1 : 0);

/** Lower case, without accents and punctuation, so "cote d'ivoire" finds "Côte d’Ivoire". */
const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N} ]/gu, '');

export const isCountryCode = (code: string | null | undefined): code is string =>
  typeof code === 'string' && code in COUNTRY_NAMES;

/** The country's name in the app language; an unknown code is shown as it is. */
export function countryName(code: string, language: string): string {
  const names = COUNTRY_NAMES[code.toUpperCase()];
  return names ? names[nameIndex(language)] : code;
}

/** The country she typed in full: its code or its whole name in either language; otherwise null. */
export function exactCountry(query: string): string | null {
  const q = fold(query.trim());
  if (q.length === 2 && isCountryCode(q.toUpperCase())) return q.toUpperCase();
  const hit = Object.entries(COUNTRY_NAMES).find(([, names]) => names.some((n) => fold(n) === q));
  return hit ? hit[0] : null;
}

/**
 * Countries for what she typed: the exact code first, then names in either language that start
 * with the text, then names that contain a word starting with it. Sorted by name in the app
 * language and capped at `limit`.
 */
export function searchCountries(query: string, language: string, limit = 6): string[] {
  const q = fold(query.trim());
  if (q === '') return [];
  const exact = q.length === 2 && isCountryCode(q.toUpperCase()) ? [q.toUpperCase()] : [];
  const starts: string[] = [];
  const words: string[] = [];
  for (const [code, names] of Object.entries(COUNTRY_NAMES)) {
    if (exact.includes(code)) continue;
    const folded = names.map(fold);
    if (folded.some((n) => n.startsWith(q))) starts.push(code);
    else if (folded.some((n) => n.split(' ').some((w) => w.startsWith(q)))) words.push(code);
  }
  const i = nameIndex(language);
  const byName = (a: string, b: string) => COUNTRY_NAMES[a][i].localeCompare(COUNTRY_NAMES[b][i]);
  return [...exact, ...starts.sort(byName), ...words.sort(byName)].slice(0, limit);
}
