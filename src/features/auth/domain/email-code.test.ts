import { authErrorCode, isValidCode, isValidEmail, normalizeEmail, RESEND_COOLDOWN_SECONDS, secondsUntilResend } from './email-code';

it('normalizes and validates email addresses', () => {
  expect(normalizeEmail('  Anna@Example.COM ')).toBe('anna@example.com');
  expect(isValidEmail('anna@example.com')).toBe(true);
  expect(isValidEmail(' anna@example.com ')).toBe(true);
  for (const bad of ['', 'anna', 'anna@', 'anna@example', 'an na@example.com', `${'a'.repeat(250)}@x.com`]) {
    expect(isValidEmail(bad)).toBe(false);
  }
});

it('accepts only six-digit codes', () => {
  expect(isValidCode('12345678')).toBe(true);
  expect(isValidCode(' 12345678 ')).toBe(true);
  expect(isValidCode('12345')).toBe(false);
  expect(isValidCode('12345a')).toBe(false);
});

it('counts down the resend cooldown', () => {
  expect(secondsUntilResend(null, 1000)).toBe(0);
  expect(secondsUntilResend(0, 0)).toBe(RESEND_COOLDOWN_SECONDS);
  expect(secondsUntilResend(0, 59_500)).toBe(1);
  expect(secondsUntilResend(0, 60_000)).toBe(0);
  expect(secondsUntilResend(0, 120_000)).toBe(0);
});

it.each([
  [{ status: 429 }, 'rate_limited'],
  [{ code: 'over_email_send_rate_limit' }, 'rate_limited'],
  [{ code: 'over_request_rate_limit' }, 'rate_limited'],
  [{ code: 'otp_expired', status: 403 }, 'code_invalid'],
  [{ code: 'invalid_credentials' }, 'code_invalid'],
  [{ code: 'email_address_invalid' }, 'email_invalid'],
  [{ code: 'validation_failed' }, 'email_invalid'],
  [{ code: 'cancelled' }, 'cancelled'],
  [new Error('network'), 'failed'],
  [null, 'failed'],
])('maps %p to %s', (error, code) => {
  expect(authErrorCode(error)).toBe(code);
});
