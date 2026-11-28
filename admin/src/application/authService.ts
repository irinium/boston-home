import type { TotpEnrollment } from '../domain/access';
import { parseEmail, parseOtp, parseTotp } from '../domain/email';
import type { ModerationErrorCode } from '../domain/errors';
import { fail, ok, type Result } from '../domain/result';
import type { AdminSession, AuthGateway } from './ports';

type Outcome<T> = Promise<Result<T, ModerationErrorCode>>;

/** Where sign-in stands after the emailed code. */
export type SignInStep =
  | { readonly kind: 'ready'; readonly session: AdminSession }
  | { readonly kind: 'mfa_enroll'; readonly session: AdminSession; readonly enrollment: TotpEnrollment }
  | { readonly kind: 'mfa_challenge'; readonly session: AdminSession; readonly factorId: string };

/**
 * Sign-in for moderators: an emailed code, then a TOTP second factor (set up on first sign-in).
 * Any account can receive a code, so after it the service asks the database whether the account
 * may moderate and signs everyone else straight out. The admin RPCs check again on every call,
 * including the second factor; this only keeps the panel closed to everyone else.
 */
export class AuthService {
  constructor(private readonly gateway: AuthGateway) {}

  async restore(): Promise<SignInStep | null> {
    const session = await this.gateway.currentSession();
    if (!session) return null;
    const step = await this.nextStep(session);
    return step.ok ? step.value : null;
  }

  /**
   * Answers the same for every well-formed address, so the public form never tells anyone whether
   * an email belongs to a Boston Home account. Only a network failure is reported.
   */
  async sendCode(emailInput: string): Outcome<string> {
    const email = parseEmail(emailInput);
    if (!email.ok) return email;
    const sent = await this.gateway.sendCode(email.value);
    return !sent.ok && sent.error === 'network' ? sent : ok(email.value);
  }

  async verifyCode(email: string, codeInput: string): Outcome<SignInStep> {
    const code = parseOtp(codeInput);
    if (!code.ok) return code;
    const session = await this.gateway.verifyCode(email, code.value);
    return session.ok ? this.nextStep(session.value) : session;
  }

  async verifyTotp(step: Exclude<SignInStep, { kind: 'ready' }>, codeInput: string): Outcome<AdminSession> {
    const code = parseTotp(codeInput);
    if (!code.ok) return code;
    const factorId = step.kind === 'mfa_enroll' ? step.enrollment.factorId : step.factorId;
    const verified = await this.gateway.verifyTotp(factorId, code.value);
    if (!verified.ok) return verified;
    const next = await this.nextStep(step.session);
    if (!next.ok) return next;
    return next.value.kind === 'ready' ? ok(next.value.session) : this.reject('not_admin');
  }

  signOut(): Promise<void> {
    return this.gateway.signOut();
  }

  private async nextStep(session: AdminSession): Outcome<SignInStep> {
    const access = await this.gateway.access();
    if (!access.ok) return this.reject(access.error);
    if (!access.value.isAdmin) return this.reject('not_admin');
    if (access.value.mfaVerified) return ok({ kind: 'ready', session });

    const factor = await this.gateway.verifiedTotpFactor();
    if (!factor.ok) return this.reject(factor.error);
    if (factor.value) return ok({ kind: 'mfa_challenge', session, factorId: factor.value });

    const enrollment = await this.gateway.enrollTotp();
    return enrollment.ok ? ok({ kind: 'mfa_enroll', session, enrollment: enrollment.value }) : this.reject(enrollment.error);
  }

  private async reject<T>(error: ModerationErrorCode): Outcome<T> {
    await this.gateway.signOut();
    return fail(error);
  }
}
