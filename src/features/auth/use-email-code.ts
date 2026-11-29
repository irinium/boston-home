// State of the email code form: CAPTCHA, send, cooldown, verify, wrong-guess cap.
import { useEffect, useState } from 'react';

import {
  authErrorCode,
  type AuthErrorCode,
  isValidCode,
  isValidEmail,
  MAX_ATTEMPTS_PER_CODE,
  normalizeEmail,
  secondsUntilResend,
} from './domain/email-code';

export type EmailCodeDeps = {
  send(email: string, captchaToken: string): Promise<void>;
  verify(email: string, code: string): Promise<void>;
  now?: () => number;
};

export type EmailCodeError = AuthErrorCode | 'too_many_attempts' | 'captcha_required';

export function useEmailCode({ send, verify, now = Date.now }: EmailCodeDeps) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  // When a code last went to each address: the cooldown is per address, so a corrected address
  // can be sent at once while going back to an earlier one still waits.
  const [sentAtByEmail, setSentAtByEmail] = useState<Record<string, number>>({});
  const [attempts, setAttempts] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<EmailCodeError | null>(null);
  // A CAPTCHA token is good for one request: after each send the widget starts a new round.
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaRound, setCaptchaRound] = useState(0);
  const [, setTick] = useState(0);

  const target = normalizeEmail(sentTo ?? email);
  const cooldownStart = sentAtByEmail[target] ?? null;

  // Re-render once a second while the cooldown of the address shown now runs.
  useEffect(() => {
    if (cooldownStart === null) return;
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [cooldownStart]);
  const resendIn = secondsUntilResend(cooldownStart, now());

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (e) {
      setError(authErrorCode(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const sendCode = async () => {
    if (!isValidEmail(email)) return setError('email_invalid');
    const address = sentTo ?? email;
    if (secondsUntilResend(cooldownStart, now()) > 0) return;
    if (captchaToken === null) return setError('captcha_required');
    const token = captchaToken;
    setCaptchaToken(null);
    setCaptchaRound((n) => n + 1);
    if (await run(() => send(address, token))) {
      setSentTo(address);
      setSentAtByEmail((sent) => ({ ...sent, [normalizeEmail(address)]: now() }));
      setAttempts(0);
      setCode('');
    }
  };

  const verifyCode = async () => {
    if (sentTo === null || !isValidCode(code)) {
      setError('code_invalid');
      return false;
    }
    if (attempts >= MAX_ATTEMPTS_PER_CODE) {
      setError('too_many_attempts');
      return false;
    }
    setAttempts((n) => n + 1);
    return run(() => verify(sentTo, code));
  };

  const changeEmail = () => {
    setSentTo(null);
    setCode('');
    setError(null);
  };

  return {
    email,
    setEmail,
    code,
    setCode,
    sentTo,
    busy,
    error,
    resendIn,
    captchaToken,
    setCaptchaToken,
    captchaRound,
    canSend: captchaToken !== null && resendIn === 0 && !busy,
    canVerify: sentTo !== null && isValidCode(code) && attempts < MAX_ATTEMPTS_PER_CODE && !busy,
    sendCode,
    verifyCode,
    changeEmail,
  };
}
