import { CORS_ALLOW_HEADERS, corsHeaders, preflight } from './cors';

const APP = 'https://app.bostonhome.example';

it('answers a preflight with 204 and the headers supabase-js needs', () => {
  expect(preflight('OPTIONS', undefined, APP)).toEqual({
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
    },
  });
  expect(CORS_ALLOW_HEADERS).toMatch(/authorization.*apikey/);
});

it('leaves other methods to the handler', () => {
  expect(preflight('POST', undefined, APP)).toBeNull();
});

it('allows only the configured origins when they are set', () => {
  const allowed = ` ${APP} , http://localhost:8081`;
  expect(corsHeaders(allowed, APP)).toMatchObject({ 'Access-Control-Allow-Origin': APP, Vary: 'Origin' });
  expect(corsHeaders(allowed, 'http://localhost:8081')['Access-Control-Allow-Origin']).toBe('http://localhost:8081');
  expect(corsHeaders(allowed, 'https://evil.example')).not.toHaveProperty('Access-Control-Allow-Origin');
  expect(corsHeaders(allowed, null)).not.toHaveProperty('Access-Control-Allow-Origin');
  expect(preflight('OPTIONS', allowed, 'https://evil.example')?.headers).not.toHaveProperty('Access-Control-Allow-Origin');
});

it('treats an empty setting as any origin', () => {
  expect(corsHeaders(' , ', APP)['Access-Control-Allow-Origin']).toBe('*');
});

it('can announce other methods', () => {
  expect(corsHeaders(undefined, APP, 'GET, OPTIONS')['Access-Control-Allow-Methods']).toBe('GET, OPTIONS');
});
