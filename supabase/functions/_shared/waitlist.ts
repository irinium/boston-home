// Waitlist sign-up (double opt-in), behind ports so it runs the same in Deno and in Jest.
//
// The visitor always gets the same answer for a valid address, whether it was new, already
// listed or already confirmed, and the confirmation mail is sent after the response, so neither
// the body nor the timing shows who is on the list.

export type WaitlistLocale = 'uk' | 'en';

export type Mail = { to: string; subject: string; text: string };

export type WaitlistPorts = {
  /** public.waitlist_request: true when a confirmation link should be mailed. Throws on refusal. */
  request: (email: string, locale: WaitlistLocale, client: string, tokenHash: Uint8Array) => Promise<boolean>;
  /** public.waitlist_mail_failed: the link was not sent, so a new try is allowed at once. */
  mailFailed: (tokenHash: Uint8Array) => Promise<void>;
  mail: (mail: Mail) => Promise<void>;
  /** A fresh secret for the confirm / remove link. */
  newToken: () => string;
  sha256: (text: string) => Promise<Uint8Array>;
  /** A keyed hash of the visitor's IP, so raw IPs are never stored. */
  clientKey: (ip: string) => Promise<string>;
  /** Runs work after the response is sent (EdgeRuntime.waitUntil in Supabase). */
  later: (work: Promise<unknown>) => void;
  log: (message: string, detail?: unknown) => void;
};

export type WaitlistConfig = { pageUrl: string; allowedOrigin: string };

const LOCALES: readonly WaitlistLocale[] = ['uk', 'en'];

export function corsHeaders(origin: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

/** The confirmation mail: neutral, with no app details beyond its name. */
export function confirmationMail(to: string, locale: WaitlistLocale, link: string): Mail {
  return locale === 'en'
    ? {
        to,
        subject: 'Boston Home: confirm your email',
        text: [
          'Hello,',
          '',
          'Please confirm that you want one email from us when Boston Home opens:',
          link,
          '',
          'The same page lets you remove your address at any time.',
          'If you did not sign up, ignore this message: the address is deleted in 48 hours.',
        ].join('\n'),
      }
    : {
        to,
        subject: 'Boston Home: підтвердіть пошту',
        text: [
          'Вітаємо!',
          '',
          'Підтвердіть, будь ласка, що хочете отримати від нас один лист, коли Boston Home відкриється:',
          link,
          '',
          'На тій самій сторінці можна будь-коли видалити свою адресу.',
          'Якщо ви не записувалися, просто проігноруйте цей лист: адресу буде видалено за 48 годин.',
        ].join('\n'),
      };
}

/**
 * The visitor's IP as Supabase's gateway sees it. The caller controls the start of
 * X-Forwarded-For, so only values the gateway itself sets are trusted: Cloudflare's
 * cf-connecting-ip (overwritten on every request), else the last X-Forwarded-For entry,
 * which the gateway appends. Any earlier entries are ignored.
 */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for')?.split(',').map((v) => v.trim()).filter(Boolean);
  return headers.get('cf-connecting-ip')?.trim() || forwarded?.at(-1) || headers.get('x-real-ip') || 'unknown';
}

export async function handleWaitlist(req: Request, ports: WaitlistPorts, config: WaitlistConfig): Promise<Response> {
  const cors = corsHeaders(config.allowedOrigin);
  const reply = (status: number, body?: unknown) =>
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { ...cors, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    });

  if (req.method === 'OPTIONS') return reply(204);
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' });

  const input = (await req.json().catch(() => null)) as { email?: unknown; locale?: unknown } | null;
  const email = typeof input?.email === 'string' ? input.email : '';
  const locale = LOCALES.find((l) => l === input?.locale);
  if (!locale) return reply(400, { error: 'invalid_request' });

  const token = ports.newToken();
  const tokenHash = await ports.sha256(token);
  try {
    const shouldMail = await ports.request(email, locale, await ports.clientKey(clientIp(req.headers)), tokenHash);
    if (shouldMail) ports.later(sendLink(ports, email, locale, token, tokenHash, config.pageUrl));
    return reply(202, { ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : String((error as { message?: unknown })?.message ?? error);
    if (message.includes('invalid_email')) return reply(400, { error: 'invalid_email' });
    if (message.includes('waitlist_busy')) return reply(429, { error: 'busy' });
    ports.log('waitlist request failed', message);
    return reply(500, { error: 'failed' });
  }
}

async function sendLink(
  ports: WaitlistPorts,
  email: string,
  locale: WaitlistLocale,
  token: string,
  tokenHash: Uint8Array,
  pageUrl: string,
) {
  const link = `${pageUrl.replace(/\/+$/, '')}/manage.html#token=${token}`;
  try {
    await ports.mail(confirmationMail(email.trim().toLowerCase(), locale, link));
  } catch (error) {
    ports.log('waitlist mail failed', error);
    await ports.mailFailed(tokenHash).catch((e) => ports.log('waitlist mail_failed not recorded', e));
  }
}
