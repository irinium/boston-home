// Rules of signing in with a one-time code sent by email. Pure: no React, no Supabase.
//
// The server-side limits are Supabase Auth's own (emails per hour, verification attempts per
// IP, code expiry; see README). These client rules only keep an honest user from hitting
// them by accident: a cooldown before another code, and a cap on wrong guesses per code.

/** Eight digits: 10^8 codes, so per-IP verification limits make guessing hopeless within the expiry. */
export const CODE_LENGTH = 8;
export const RESEND_COOLDOWN_SECONDS = 60;
export const MAX_ATTEMPTS_PER_CODE = 5;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const normalizeEmail = (value: string) => value.trim().toLowerCase();

export const isValidEmail = (value: string) => value.length <= 254 && EMAIL.test(normalizeEmail(value));

export const isValidCode = (value: string) => new RegExp(`^\\d{${CODE_LENGTH}}$`).test(value.trim());

/** Seconds until another code may be requested; 0 when it may be requested now. */
export function secondsUntilResend(sentAt: number | null, now: number): number {
  if (sentAt === null) return 0;
  return Math.max(0, Math.ceil((sentAt + RESEND_COOLDOWN_SECONDS * 1000 - now) / 1000));
}

export type AuthErrorCode = 'rate_limited' | 'code_invalid' | 'email_invalid' | 'captcha_failed' | 'cancelled' | 'failed';

/** Maps a Supabase Auth error (or any thrown value) to a message code. */
export function authErrorCode(error: unknown): AuthErrorCode {
  const { code, status } = (error ?? {}) as { code?: string; status?: number };
  if (status === 429 || code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit') return 'rate_limited';
  if (code === 'otp_expired' || code === 'invalid_credentials') return 'code_invalid';
  if (code === 'email_address_invalid' || code === 'validation_failed') return 'email_invalid';
  if (code === 'captcha_failed') return 'captcha_failed';
  if (code === 'cancelled') return 'cancelled';
  return 'failed';
}
