// CAPTCHA in front of email codes. Pure: no React, no WebView.
//
// Supabase Auth checks the token (Attack Protection → CAPTCHA); the app only shows the widget
// in a WebView and hands the token to signInWithOtp. A token is good for one request, so the
// widget is shown again before every new code.

export type CaptchaProvider = 'turnstile' | 'hcaptcha';

export type CaptchaConfig = {
  provider: CaptchaProvider;
  siteKey: string;
  /** The https origin the widget page is served from; it must be an allowed hostname of the site key. */
  origin: string;
};

export type CaptchaEnv = {
  provider?: string;
  siteKey?: string;
  origin?: string;
};

const PROVIDERS: Record<CaptchaProvider, { script: string; global: string; language: string; frames: string[] }> = {
  turnstile: {
    script: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onCaptchaLoad',
    global: 'turnstile',
    language: 'language',
    frames: ['https://challenges.cloudflare.com'],
  },
  hcaptcha: {
    script: 'https://js.hcaptcha.com/1/api.js?render=explicit&onload=onCaptchaLoad',
    global: 'hcaptcha',
    language: 'hl',
    frames: ['https://hcaptcha.com', 'https://js.hcaptcha.com', 'https://newassets.hcaptcha.com', 'https://api.hcaptcha.com'],
  },
};

// Site keys of both providers are letters, digits, '-' and '_'; anything else is refused, so the
// key can be written into the page without escaping.
const SITE_KEY = /^[A-Za-z0-9_-]{8,100}$/;

const httpsOrigin = (value: string): string | null => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.username === '' && url.password === '' ? url.origin : null;
  } catch {
    return null;
  }
};

/** The CAPTCHA settings of this build, or null when CAPTCHA (and so email sign-in) is not set up. */
export function captchaConfig(env: CaptchaEnv): CaptchaConfig | null {
  const provider = (env.provider?.trim() || 'turnstile') as CaptchaProvider;
  const siteKey = env.siteKey?.trim() ?? '';
  const origin = httpsOrigin(env.origin?.trim() ?? '');
  if (!(provider in PROVIDERS) || !SITE_KEY.test(siteKey) || origin === null) return null;
  return { provider, siteKey, origin };
}

/** The widget page. It posts `token`, `expired` and `error` messages to the app. */
export function captchaHtml(config: CaptchaConfig, language: string): string {
  const p = PROVIDERS[config.provider];
  const lang = /^[a-z]{2}$/.test(language) ? language : 'en';
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>html,body{margin:0;background:transparent}#w{display:flex;justify-content:center}</style>
<script>
function post(m){window.ReactNativeWebView.postMessage(JSON.stringify(m));}
function onCaptchaLoad(){
  window.${p.global}.render('#w', {
    sitekey: '${config.siteKey}',
    ${p.language}: '${lang}',
    callback: function(t){post({type:'token',token:t});},
    'expired-callback': function(){post({type:'expired'});},
    'error-callback': function(){post({type:'error'});}
  });
}
</script>
<script src="${p.script}" async defer onerror="post({type:'error'})"></script>
</head><body><div id="w"></div></body></html>`;
}

export type CaptchaEvent = { type: 'token'; token: string } | { type: 'expired' } | { type: 'error' };

/** Reads a message from the widget page; anything unexpected is ignored. */
export function parseCaptchaMessage(data: string): CaptchaEvent | null {
  let m: unknown;
  try {
    m = JSON.parse(data);
  } catch {
    return null;
  }
  const { type, token } = (m ?? {}) as { type?: unknown; token?: unknown };
  if (type === 'token') return typeof token === 'string' && token.length > 0 && token.length <= 4096 ? { type, token } : null;
  if (type === 'expired' || type === 'error') return { type };
  return null;
}

/**
 * Whether the WebView may load a URL. The page itself never navigates: only the provider's
 * frames load, and any top-level navigation (a link in the widget) is refused.
 */
export function captchaMayLoad(config: CaptchaConfig, url: string, isTopFrame: boolean): boolean {
  if (url === 'about:blank') return true;
  const origin = httpsOrigin(url);
  if (origin === null) return false;
  if (isTopFrame) return origin === config.origin;
  return PROVIDERS[config.provider].frames.includes(origin);
}
