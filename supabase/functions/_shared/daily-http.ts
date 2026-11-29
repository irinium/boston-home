// The Daily REST adapter for Deno Edge Functions.
import type { DailyApi } from './video.ts';

export const DAILY_API_URL = 'https://api.daily.co/v1';

/** `baseUrl` (env DAILY_API_URL) points local runs at a stub; empty means the real Daily API. */
export function dailyApi(apiKey: string, baseUrl?: string): DailyApi {
  const base = (baseUrl || DAILY_API_URL).replace(/\/+$/, '');
  return (path, init = {}) =>
    fetch(`${base}${path}`, {
      method: init.method ?? 'GET',
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    });
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
