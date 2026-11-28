// Waitlist calls for the landing pages: pure helpers plus Supabase calls behind an
// injected fetch, so it runs the same in the browser and in tests.

/** @typedef {'uk' | 'en'} Locale */
/** @typedef {'joined' | 'invalid' | 'busy' | 'error'} JoinResult */

export const LOCALES = /** @type {const} */ (['uk', 'en']);
const EMAIL = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/;
const MAX_EMAIL = 254;
export const TIMEOUT_MS = 15000;

/** @param {string} raw */
export function normalizeEmail(raw) {
  return String(raw ?? '').trim().toLowerCase();
}

/** The same rule as public.waitlist_request, so most typos are caught before a request. */
export function isValidEmail(raw) {
  const email = normalizeEmail(raw);
  return email.length <= MAX_EMAIL && EMAIL.test(email);
}

/**
 * The language to show: an explicit ?lang= wins, then the visitor's saved choice, then the
 * browser languages. Ukrainian is the default, since the first audience is Ukrainian.
 * @param {{ query?: string, saved?: string | null, languages?: readonly string[] }} input
 * @returns {Locale}
 */
export function pickLocale({ query = '', saved = null, languages = [] }) {
  const fromQuery = new URLSearchParams(query).get('lang');
  for (const candidate of [fromQuery, saved, ...languages]) {
    const base = String(candidate ?? '').toLowerCase().split('-')[0];
    if (base === 'uk' || base === 'en') return base;
  }
  return 'uk';
}

/**
 * @typedef {{ supabaseUrl: string, supabaseAnonKey: string, fetch: typeof fetch, timeoutMs?: number }} Deps
 */

/** @param {Deps} deps @param {string} path @param {unknown} body */
function post(deps, path, body) {
  return deps.fetch(`${deps.supabaseUrl}${path}`, {
    method: 'POST',
    headers: {
      apikey: deps.supabaseAnonKey,
      Authorization: `Bearer ${deps.supabaseAnonKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(deps.timeoutMs ?? TIMEOUT_MS),
  });
}

/**
 * Asks the `waitlist` Edge Function to mail a confirmation link. The answer is the same whether
 * the address was new or already listed. Never throws: every outcome maps to a message.
 * @param {Deps} deps
 * @param {string} rawEmail
 * @param {Locale} locale
 * @returns {Promise<JoinResult>}
 */
export async function joinWaitlist(deps, rawEmail, locale) {
  if (!isValidEmail(rawEmail)) return 'invalid';
  try {
    const res = await post(deps, '/functions/v1/waitlist', { email: normalizeEmail(rawEmail), locale });
    if (res.ok) return 'joined';
    if (res.status === 429) return 'busy';
    const body = await res.json().catch(() => null);
    return body?.error === 'invalid_email' ? 'invalid' : 'error';
  } catch {
    return 'error';
  }
}

/** The secret from a confirm / remove link: manage.html#token=... (a fragment never reaches servers). */
export function tokenFromHash(hash) {
  const token = new URLSearchParams(String(hash ?? '').replace(/^#/, '')).get('token') ?? '';
  return /^[0-9a-f]{64}$/.test(token) ? token : null;
}

/**
 * Confirms the address behind the link.
 * @param {Deps} deps @param {string} token
 * @returns {Promise<'confirmed' | 'expired' | 'error'>}
 */
export async function confirmWaitlist(deps, token) {
  try {
    const res = await post(deps, '/rest/v1/rpc/confirm_waitlist', { p_token: token });
    if (!res.ok) return 'error';
    return (await res.json()) === true ? 'confirmed' : 'expired';
  } catch {
    return 'error';
  }
}

/**
 * Deletes the address behind the link.
 * @param {Deps} deps @param {string} token
 * @returns {Promise<'removed' | 'error'>}
 */
export async function leaveWaitlist(deps, token) {
  try {
    const res = await post(deps, '/rest/v1/rpc/leave_waitlist', { p_token: token });
    return res.ok ? 'removed' : 'error';
  } catch {
    return 'error';
  }
}
