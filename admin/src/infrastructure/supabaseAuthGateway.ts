import type { AdminSession, AuthGateway, GatewayResult } from '../application/ports';
import type { AdminAccess, TotpEnrollment } from '../domain/access';
import { fail, ok } from '../domain/result';
import { callRpc, toErrorCode, type RpcClient, type RpcError } from './rpc';
import { whoamiSchema } from './schemas';

interface AuthUser {
  readonly id: string;
  readonly email?: string | undefined;
}

/** The subset of `supabase.auth` the panel uses (adapted in supabaseClient.ts). */
export interface AuthClient {
  getSession(): Promise<{ data: { session: { user: AuthUser } | null } }>;
  signInWithOtp(credentials: { email: string; options: { shouldCreateUser: boolean } }): Promise<{ error: RpcError | null }>;
  verifyOtp(params: { email: string; token: string; type: 'email' }): Promise<{
    data: { user: AuthUser | null };
    error: RpcError | null;
  }>;
  signOut(): Promise<unknown>;
  mfa: {
    listFactors(): Promise<{ data: { totp: readonly { id: string; status: string }[] } | null; error: RpcError | null }>;
    enroll(params: { factorType: 'totp' }): Promise<{
      data: { id: string; totp: { qr_code: string; secret: string } } | null;
      error: RpcError | null;
    }>;
    challengeAndVerify(params: { factorId: string; code: string }): Promise<{ error: RpcError | null }>;
  };
}

const toSession = (user: AuthUser): AdminSession => ({ userId: user.id, email: user.email ?? null });

export class SupabaseAuthGateway implements AuthGateway {
  constructor(
    private readonly auth: AuthClient,
    private readonly rpc: RpcClient,
  ) {}

  async currentSession(): Promise<AdminSession | null> {
    const { data } = await this.auth.getSession();
    return data.session ? toSession(data.session.user) : null;
  }

  async sendCode(email: string): GatewayResult<void> {
    // Never create accounts from the admin panel: admins already exist.
    const { error } = await this.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
    return error ? fail(toErrorCode(error)) : ok(undefined);
  }

  async verifyCode(email: string, code: string): GatewayResult<AdminSession> {
    const { data, error } = await this.auth.verifyOtp({ email, token: code, type: 'email' });
    if (error) return fail(this.codeError(error));
    return data.user ? ok(toSession(data.user)) : fail('invalid_code');
  }

  access(): GatewayResult<AdminAccess> {
    return callRpc(this.rpc, 'admin_whoami', {}, whoamiSchema);
  }

  async verifiedTotpFactor(): GatewayResult<string | null> {
    const { data, error } = await this.auth.mfa.listFactors();
    if (error || !data) return fail(error ? toErrorCode(error) : 'unexpected');
    return ok(data.totp.find((factor) => factor.status === 'verified')?.id ?? null);
  }

  async enrollTotp(): GatewayResult<TotpEnrollment> {
    const { data, error } = await this.auth.mfa.enroll({ factorType: 'totp' });
    if (error || !data) return fail(error ? toErrorCode(error) : 'unexpected');
    return ok({ factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret });
  }

  async verifyTotp(factorId: string, code: string): GatewayResult<void> {
    const { error } = await this.auth.mfa.challengeAndVerify({ factorId, code });
    return error ? fail(this.codeError(error)) : ok(undefined);
  }

  async signOut(): Promise<void> {
    await this.auth.signOut();
  }

  /** A failed code check is always "wrong code", except when the network is down. */
  private codeError(error: RpcError) {
    return toErrorCode(error) === 'network' ? 'network' : 'invalid_code';
  }
}
