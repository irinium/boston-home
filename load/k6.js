// Load test for a LOCAL Supabase stack seeded with load/seed.sql (see docs/load-test.md).
// Env: API_URL, ANON_KEY, JWT_SECRET (from `supabase status -o env`), MEMBERS (seeded count),
// VUS (peak virtual users, default 200), DURATION (steady phase, default 3m).
import encoding from 'k6/encoding';
import crypto from 'k6/crypto';
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';

const API = __ENV.API_URL;
const ANON = __ENV.ANON_KEY;
const SECRET = __ENV.JWT_SECRET;
const MEMBERS = Number(__ENV.MEMBERS || 2000);
const VUS = Number(__ENV.VUS || 200);
const DURATION = __ENV.DURATION || '3m';

// Business refusals (limits, budgets, duplicates) are expected under load and are not failures.
const refused = new Counter('business_refusals');
const searchTime = new Trend('search_ms', true);
const detailTime = new Trend('detail_ms', true);
const accountTime = new Trend('account_ms', true);
const requestTime = new Trend('send_request_ms', true);

export const options = {
  scenarios: {
    // Guests browse the showcase; members search, open listings and now and then send a request.
    guests: { executor: 'ramping-vus', exec: 'guest', stages: [
      { duration: '30s', target: Math.ceil(VUS * 0.3) }, { duration: DURATION, target: Math.ceil(VUS * 0.3) }, { duration: '20s', target: 0 }] },
    members: { executor: 'ramping-vus', exec: 'member', stages: [
      { duration: '30s', target: Math.ceil(VUS * 0.7) }, { duration: DURATION, target: Math.ceil(VUS * 0.7) }, { duration: '20s', target: 0 }] },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'], // server errors and timeouts only, see responseCallback
    search_ms: ['p(95)<800'],
    detail_ms: ['p(95)<800'],
    account_ms: ['p(95)<500'],
  },
};

http.setResponseCallback(http.expectedStatuses({ min: 200, max: 499 }));

const b64url = (s) => encoding.b64encode(s, 'rawurl');

function token(n) {
  const sub = '10000000-0000-4000-8000-' + n.toString(16).padStart(12, '0');
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify({ sub, role: 'authenticated', aud: 'authenticated', aal: 'aal1', iat: now, exp: now + 3600 }));
  const sig = crypto.hmac('sha256', SECRET, `${head}.${body}`, 'base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${head}.${body}.${sig}`;
}

const COUNTRIES = ['UA', 'PL', 'DE', 'CZ', 'IT', 'ES', 'PT', 'FR', 'RO', 'LV', 'NL', 'AT'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

function rpc(name, args, bearer, trend) {
  const res = http.post(`${API}/rest/v1/rpc/${name}`, JSON.stringify(args), {
    headers: { apikey: ANON, Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
    tags: { rpc: name },
  });
  trend.add(res.timings.duration);
  if (res.status >= 400 && res.status < 500) refused.add(1, { rpc: name });
  check(res, { [`${name} answered`]: (r) => r.status < 500 });
  return res;
}

function filters() {
  const f = { p_country: pick(COUNTRIES), p_limit: 20, p_offset: 0 };
  if (Math.random() < 0.3) f.p_languages = ['uk'];
  if (Math.random() < 0.2) f.p_no_pets = true;
  if (Math.random() < 0.2) f.p_age_bands = ['25_34', '35_44'];
  return f;
}

export function guest() {
  rpc('search_listings', filters(), ANON, searchTime);
  sleep(2 + Math.random() * 3);
}

export function member() {
  const me = 1 + ((__VU * 7919 + __ITER) % MEMBERS);
  const jwt = token(me);
  if (__ITER === 0) rpc('my_account', {}, jwt, accountTime);
  const res = rpc('search_listings', filters(), jwt, searchTime);
  sleep(1 + Math.random() * 2);
  const items = res.status === 200 ? res.json() : [];
  if (items.length > 0) {
    const listing = pick(items);
    rpc('listing_detail', { p_id: listing.id }, jwt, detailTime);
    sleep(2 + Math.random() * 3);
    if (Math.random() < 0.05) {
      rpc('send_connection_request', { p_listing_id: listing.id, p_message: 'Hello! I would like to meet and talk about sharing a home.' }, jwt, requestTime);
    }
  }
  sleep(1 + Math.random() * 2);
}
