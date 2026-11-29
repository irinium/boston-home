import { captchaConfig, captchaHtml, captchaMayLoad, parseCaptchaMessage } from './captcha';

const turnstile = { provider: 'turnstile' as const, siteKey: '0x4AAAAAAA-test_key', origin: 'https://bostonhome.app' };
const hcaptcha = { ...turnstile, provider: 'hcaptcha' as const, siteKey: '10000000-ffff-ffff-ffff-000000000001' };

describe('captchaConfig', () => {
  it('defaults to Turnstile and keeps only the origin of the page URL', () => {
    expect(captchaConfig({ siteKey: ' 0x4AAAAAAA-test_key ', origin: 'https://bostonhome.app/captcha' })).toEqual(turnstile);
    expect(captchaConfig({ provider: 'hcaptcha', siteKey: hcaptcha.siteKey, origin: 'https://bostonhome.app' })).toEqual(hcaptcha);
  });

  it('is off without a usable key, provider or https origin', () => {
    expect(captchaConfig({})).toBeNull();
    expect(captchaConfig({ siteKey: turnstile.siteKey })).toBeNull();
    expect(captchaConfig({ siteKey: turnstile.siteKey, origin: 'http://bostonhome.app' })).toBeNull();
    expect(captchaConfig({ siteKey: turnstile.siteKey, origin: 'https://u:p@bostonhome.app' })).toBeNull();
    expect(captchaConfig({ siteKey: turnstile.siteKey, origin: 'not a url' })).toBeNull();
    expect(captchaConfig({ provider: 'recaptcha', siteKey: turnstile.siteKey, origin: turnstile.origin })).toBeNull();
    expect(captchaConfig({ siteKey: "x'); alert(1); ('", origin: turnstile.origin })).toBeNull();
  });
});

describe('captchaHtml', () => {
  it('renders the Turnstile widget with the key and language', () => {
    const html = captchaHtml(turnstile, 'uk');
    expect(html).toContain('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onCaptchaLoad');
    expect(html).toContain("window.turnstile.render('#w'");
    expect(html).toContain("sitekey: '0x4AAAAAAA-test_key'");
    expect(html).toContain("language: 'uk'");
  });

  it('renders hCaptcha, and falls back to English for an odd language tag', () => {
    const html = captchaHtml(hcaptcha, "en'-x");
    expect(html).toContain('https://js.hcaptcha.com/1/api.js?render=explicit&onload=onCaptchaLoad');
    expect(html).toContain("window.hcaptcha.render('#w'");
    expect(html).toContain("hl: 'en'");
  });
});

it('reads only well-formed widget messages', () => {
  expect(parseCaptchaMessage('{"type":"token","token":"abc"}')).toEqual({ type: 'token', token: 'abc' });
  expect(parseCaptchaMessage('{"type":"expired"}')).toEqual({ type: 'expired' });
  expect(parseCaptchaMessage('{"type":"error"}')).toEqual({ type: 'error' });
  expect(parseCaptchaMessage('{"type":"token","token":""}')).toBeNull();
  expect(parseCaptchaMessage(JSON.stringify({ type: 'token', token: 'x'.repeat(5000) }))).toBeNull();
  expect(parseCaptchaMessage('{"type":"other"}')).toBeNull();
  expect(parseCaptchaMessage('null')).toBeNull();
  expect(parseCaptchaMessage('not json')).toBeNull();
});

it('lets the page load only its own origin on top and the provider frames inside', () => {
  expect(captchaMayLoad(turnstile, 'https://bostonhome.app/', true)).toBe(true);
  expect(captchaMayLoad(turnstile, 'about:blank', false)).toBe(true);
  expect(captchaMayLoad(turnstile, 'https://challenges.cloudflare.com/cdn-cgi/challenge-platform/x', false)).toBe(true);
  expect(captchaMayLoad(turnstile, 'https://challenges.cloudflare.com/x', true)).toBe(false);
  expect(captchaMayLoad(turnstile, 'https://www.cloudflare.com/privacypolicy/', true)).toBe(false);
  expect(captchaMayLoad(turnstile, 'https://evil.example/', false)).toBe(false);
  expect(captchaMayLoad(turnstile, 'http://bostonhome.app/', true)).toBe(false);
  expect(captchaMayLoad(hcaptcha, 'https://newassets.hcaptcha.com/captcha/v1/x', false)).toBe(true);
  expect(captchaMayLoad(hcaptcha, 'https://challenges.cloudflare.com/x', false)).toBe(false);
});
