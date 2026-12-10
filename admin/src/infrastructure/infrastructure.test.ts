import { describe, expect, it, vi } from 'vitest';

import { parseMemberNotice } from '../domain/memberNotice';
import type { Reason } from '../domain/reason';
import type { RpcClient, RpcResponse } from './rpc';
import { callRpc, toErrorCode } from './rpc';
import { voidSchema } from './schemas';
import { SupabaseAuthGateway, type AuthClient } from './supabaseAuthGateway';
import { SupabaseModerationGateway } from './supabaseModerationGateway';
import { SupabaseSignalGateway } from './supabaseSignalGateway';
import { SupabaseAnalyticsGateway } from './supabaseAnalyticsGateway';
import { SupabaseAccountLinkGateway } from './supabaseAccountLinkGateway';
import { PHOTO_URL_SECONDS, SupabasePhotoGateway, type SignedUrlClient } from './supabasePhotoGateway';

const client = (response: RpcResponse | Error) => {
  const rpc = vi.fn((): PromiseLike<RpcResponse> =>
    (response instanceof Error ? Promise.reject(response) : Promise.resolve(response)));
  return { rpc } satisfies RpcClient;
};

const reportRow = {
  id: 'r1',
  reason: 'threat',
  is_serious: true,
  priority: 0,
  details: 'she wrote threats',
  snapshot: { display_name: 'Olena', listing: { title: 'Home', about: 'About', looking_for: 'Looking' }, request_message: 'Hi' },
  status: 'open',
  created_at: '2026-11-01T10:00:00.123456Z',
  cursor_created_at: '2026-11-01T10:00:00.123456Z',
  resolved_at: null,
  reported_id: 'u1',
  reported_display_name: 'Olena',
  reported_is_suspended: false,
  listing_id: 'l1',
  listing_status: 'active',
  open_reports_against: 2,
};

const reason = 'fake photos' as Reason;

describe('callRpc', () => {
  it('maps returned errors, thrown errors and network failures to codes', async () => {
    expect(await callRpc(client({ data: null, error: { message: 'not_admin' } }), 'f', {}, voidSchema))
      .toEqual({ ok: false, error: 'not_admin' });
    expect(await callRpc(client(new Error('TypeError: Failed to fetch')), 'f', {}, voidSchema))
      .toEqual({ ok: false, error: 'network' });
    const throwsString = { rpc: () => Promise.reject('boom') } as unknown as RpcClient;
    expect(await callRpc(throwsString, 'f', {}, voidSchema)).toEqual({ ok: false, error: 'unexpected' });
  });

  it('rejects payloads that do not match the schema', async () => {
    const gateway = new SupabaseModerationGateway(client({ data: [{ id: 1 }], error: null }));
    expect(await gateway.reportQueue({ statuses: ['open'], after: null, limit: 10 })).toEqual({ ok: false, error: 'unexpected' });
    const badDate = new SupabaseModerationGateway(client({ data: [{ ...reportRow, created_at: 'nope' }], error: null }));
    expect(await badDate.reportQueue({ statuses: ['open'], after: null, limit: 10 })).toEqual({ ok: false, error: 'unexpected' });
  });

  it('recognises other network messages', () => {
    expect(toErrorCode({ message: 'Network request failed' })).toBe('network');
    expect(toErrorCode({ message: 'Load failed' })).toBe('network');
  });
});

describe('SupabaseModerationGateway', () => {
  it('maps the queue arguments and rows', async () => {
    const rpc = client({ data: [reportRow], error: null });
    const gateway = new SupabaseModerationGateway(rpc);
    const result = await gateway.reportQueue({
      statuses: ['open', 'reviewing'],
      after: { priority: 1, createdAt: '2026-10-01T00:00:00.000001Z', id: 'r0' },
      limit: 50,
    });
    expect(rpc.rpc).toHaveBeenCalledWith('admin_report_queue', {
      p_statuses: ['open', 'reviewing'],
      p_after_priority: 1,
      p_after_created_at: '2026-10-01T00:00:00.000001Z',
      p_after_id: 'r0',
      p_limit: 50,
    });
    expect(result).toEqual({
      ok: true,
      value: [{
        id: 'r1',
        reason: 'threat',
        isSerious: true,
        priority: 0,
        details: 'she wrote threats',
        snapshot: { displayName: 'Olena', listingTitle: 'Home', listingText: 'About\n\nLooking', requestMessage: 'Hi' },
        status: 'open',
        createdAt: new Date('2026-11-01T10:00:00.123Z'),
        cursorCreatedAt: '2026-11-01T10:00:00.123456Z',
        resolvedAt: null,
        reportedId: 'u1',
        reportedDisplayName: 'Olena',
        reportedIsSuspended: false,
        listingId: 'l1',
        listingStatus: 'active',
        openReportsAgainst: 2,
      }],
    });
  });

  it('accepts an empty snapshot from a report on a deleted account', async () => {
    const rpc = client({ data: [{ ...reportRow, snapshot: {}, reported_id: null, reported_display_name: null, listing_id: null, listing_status: null }], error: null });
    const result = await new SupabaseModerationGateway(rpc).reportQueue({ statuses: ['open'], after: null, limit: 1 });
    expect(rpc.rpc).toHaveBeenCalledWith('admin_report_queue', expect.objectContaining({ p_after_priority: null, p_after_created_at: null, p_after_id: null }));
    expect(result.ok && result.value[0]?.snapshot).toEqual({ displayName: null, listingTitle: null, listingText: null, requestMessage: null });
  });

  it('maps an account summary', async () => {
    const rpc = client({
      data: {
        id: 'u1', display_name: null, created_at: '2026-10-01T00:00:00Z', verification_status: 'verified',
        is_suspended: true, suspended_reason: 'auto: report r1', is_admin: false, is_self: false, listing: null,
        open_reports: 1, total_reports: 3,
      },
      error: null,
    });
    const result = await new SupabaseModerationGateway(rpc).account('u1');
    expect(rpc.rpc).toHaveBeenCalledWith('admin_account', { p_user_id: 'u1' });
    expect(result).toEqual({
      ok: true,
      value: {
        id: 'u1', displayName: null, createdAt: new Date('2026-10-01T00:00:00Z'), verificationStatus: 'verified',
        isSuspended: true, suspendedReason: 'auto: report r1', isAdmin: false, isSelf: false, listing: null, openReports: 1, totalReports: 3,
      },
    });
  });

  it.each([
    ['unsuspendAccount', 'admin_unsuspend_account', { p_user_id: 'u1', p_reason: reason }],
    ['unhideListing', 'admin_unhide_listing', { p_listing_id: 'u1', p_reason: reason }],
  ] as const)('%s calls %s', async (method, fn, args) => {
    const rpc = client({ data: null, error: null });
    expect(await new SupabaseModerationGateway(rpc)[method]('u1', reason)).toEqual({ ok: true, value: undefined });
    expect(rpc.rpc).toHaveBeenCalledWith(fn, args);
  });

  it.each([
    ['suspendAccount', 'admin_suspend_account', { p_user_id: 'u1', p_reason: reason, p_ground: 'threats', p_statement: 'Threats in requests.' }],
    ['hideListing', 'admin_hide_listing', { p_listing_id: 'u1', p_reason: reason, p_ground: 'threats', p_statement: 'Threats in requests.' }],
    ['explainSuspension', 'admin_explain_suspension', { p_user_id: 'u1', p_reason: reason, p_ground: 'threats', p_statement: 'Threats in requests.' }],
    ['explainHiddenListing', 'admin_explain_hidden_listing', { p_listing_id: 'u1', p_reason: reason, p_ground: 'threats', p_statement: 'Threats in requests.' }],
  ] as const)('%s calls %s with the rule and the text for the member', async (method, fn, args) => {
    const rpc = client({ data: null, error: null });
    const notice = parseMemberNotice('threats', 'Threats in requests.');
    if (!notice.ok) throw new Error('bad notice');
    expect(await new SupabaseModerationGateway(rpc)[method]('u1', reason, notice.value)).toEqual({ ok: true, value: undefined });
    expect(rpc.rpc).toHaveBeenCalledWith(fn, args);
  });

  it('sets a report status', async () => {
    const rpc = client({ data: null, error: null });
    await new SupabaseModerationGateway(rpc).setReportStatus('r1', 'dismissed', 'duplicate');
    expect(rpc.rpc).toHaveBeenCalledWith('admin_set_report_status', { p_report_id: 'r1', p_status: 'dismissed', p_note: 'duplicate' });
  });

  it('maps the audit log', async () => {
    const rpc = client({
      data: [{
        id: 7, admin_id: null, action: 'hide_listing', target_user_id: 'u1', target_listing_id: 'l1',
        target_report_id: null, reason: 'contacts', details: { previous_status: 'active' }, created_at: '2026-11-28T12:00:00Z',
      }],
      error: null,
    });
    const result = await new SupabaseModerationGateway(rpc).auditLog({ beforeId: 10, targetUserId: null, limit: 5 });
    expect(rpc.rpc).toHaveBeenCalledWith('admin_moderation_log', { p_before_id: 10, p_target_user_id: null, p_limit: 5 });
    expect(result.ok && result.value[0]).toEqual({
      id: 7, adminId: null, action: 'hide_listing', targetUserId: 'u1', targetListingId: 'l1', targetReportId: null,
      reason: 'contacts', details: { previous_status: 'active' }, createdAt: new Date('2026-11-28T12:00:00Z'),
    });
  });
});

describe('SupabaseAuthGateway', () => {
  const authClient = (overrides: Partial<AuthClient> = {}): AuthClient => ({
    getSession: vi.fn(async () => ({ data: { session: { user: { id: 'u1', email: 'a@b.cd' } } } })),
    signInWithOtp: vi.fn(async () => ({ error: null })),
    verifyOtp: vi.fn(async () => ({ data: { user: { id: 'u1' } }, error: null })),
    signOut: vi.fn(async () => ({})),
    mfa: {
      listFactors: vi.fn(async () => ({ data: { totp: [{ id: 'f0', status: 'unverified' }, { id: 'f1', status: 'verified' }] }, error: null })),
      enroll: vi.fn(async () => ({ data: { id: 'f2', totp: { qr_code: 'data:qr', secret: 'SECRET' } }, error: null })),
      challengeAndVerify: vi.fn(async () => ({ error: null })),
    },
    ...overrides,
  });

  it('reads the current session', async () => {
    expect(await new SupabaseAuthGateway(authClient(), client({ data: null, error: null })).currentSession())
      .toEqual({ userId: 'u1', email: 'a@b.cd' });
    const none = authClient({ getSession: async () => ({ data: { session: null } }) });
    expect(await new SupabaseAuthGateway(none, client({ data: null, error: null })).currentSession()).toBeNull();
  });

  it('never creates accounts when sending a code', async () => {
    const auth = authClient();
    expect(await new SupabaseAuthGateway(auth, client({ data: null, error: null })).sendCode('a@b.cd')).toEqual({ ok: true, value: undefined });
    expect(auth.signInWithOtp).toHaveBeenCalledWith({ email: 'a@b.cd', options: { shouldCreateUser: false } });
    const failing = authClient({ signInWithOtp: async () => ({ error: { message: 'Failed to fetch' } }) });
    expect(await new SupabaseAuthGateway(failing, client({ data: null, error: null })).sendCode('a@b.cd')).toEqual({ ok: false, error: 'network' });
  });

  it('verifies a code', async () => {
    const auth = authClient();
    const gateway = new SupabaseAuthGateway(auth, client({ data: null, error: null }));
    expect(await gateway.verifyCode('a@b.cd', '123456')).toEqual({ ok: true, value: { userId: 'u1', email: null } });
    expect(auth.verifyOtp).toHaveBeenCalledWith({ email: 'a@b.cd', token: '123456', type: 'email' });
  });

  it('reports a wrong code, a missing user and a network failure', async () => {
    const wrong = authClient({ verifyOtp: async () => ({ data: { user: null }, error: { message: 'Token has expired' } }) });
    expect(await new SupabaseAuthGateway(wrong, client({ data: null, error: null })).verifyCode('a@b.cd', '1')).toEqual({ ok: false, error: 'invalid_code' });
    const noUser = authClient({ verifyOtp: async () => ({ data: { user: null }, error: null }) });
    expect(await new SupabaseAuthGateway(noUser, client({ data: null, error: null })).verifyCode('a@b.cd', '1')).toEqual({ ok: false, error: 'invalid_code' });
    const offline = authClient({ verifyOtp: async () => ({ data: { user: null }, error: { message: 'Failed to fetch' } }) });
    expect(await new SupabaseAuthGateway(offline, client({ data: null, error: null })).verifyCode('a@b.cd', '1')).toEqual({ ok: false, error: 'network' });
  });

  it('asks the database whether the caller may moderate', async () => {
    const rpc = client({ data: { user_id: 'u1', is_admin: true, mfa_verified: false }, error: null });
    expect(await new SupabaseAuthGateway(authClient(), rpc).access()).toEqual({ ok: true, value: { isAdmin: true, mfaVerified: false } });
    expect(rpc.rpc).toHaveBeenCalledWith('admin_whoami', {});
  });

  const none = client({ data: null, error: null });

  it('finds a verified authenticator, ignoring unfinished ones', async () => {
    expect(await new SupabaseAuthGateway(authClient(), none).verifiedTotpFactor()).toEqual({ ok: true, value: 'f1' });
    const empty = authClient({ mfa: { ...authClient().mfa, listFactors: async () => ({ data: { totp: [] }, error: null }) } });
    expect(await new SupabaseAuthGateway(empty, none).verifiedTotpFactor()).toEqual({ ok: true, value: null });
    const broken = authClient({ mfa: { ...authClient().mfa, listFactors: async () => ({ data: null, error: null }) } });
    expect(await new SupabaseAuthGateway(broken, none).verifiedTotpFactor()).toEqual({ ok: false, error: 'unexpected' });
    const offline = authClient({ mfa: { ...authClient().mfa, listFactors: async () => ({ data: null, error: { message: 'Failed to fetch' } }) } });
    expect(await new SupabaseAuthGateway(offline, none).verifiedTotpFactor()).toEqual({ ok: false, error: 'network' });
  });

  it('enrolls a TOTP factor', async () => {
    const auth = authClient();
    expect(await new SupabaseAuthGateway(auth, none).enrollTotp()).toEqual({ ok: true, value: { factorId: 'f2', qrCode: 'data:qr', secret: 'SECRET' } });
    expect(auth.mfa.enroll).toHaveBeenCalledWith({ factorType: 'totp' });
    const failing = authClient({ mfa: { ...authClient().mfa, enroll: async () => ({ data: null, error: { message: 'mfa_disabled' } }) } });
    expect(await new SupabaseAuthGateway(failing, none).enrollTotp()).toEqual({ ok: false, error: 'unexpected' });
    const empty = authClient({ mfa: { ...authClient().mfa, enroll: async () => ({ data: null, error: null }) } });
    expect(await new SupabaseAuthGateway(empty, none).enrollTotp()).toEqual({ ok: false, error: 'unexpected' });
  });

  it('verifies a TOTP code', async () => {
    const auth = authClient();
    expect(await new SupabaseAuthGateway(auth, none).verifyTotp('f1', '123456')).toEqual({ ok: true, value: undefined });
    expect(auth.mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: 'f1', code: '123456' });
    const wrong = authClient({ mfa: { ...authClient().mfa, challengeAndVerify: async () => ({ error: { message: 'Invalid TOTP code' } }) } });
    expect(await new SupabaseAuthGateway(wrong, none).verifyTotp('f1', '000000')).toEqual({ ok: false, error: 'invalid_code' });
  });

  it('signs out', async () => {
    const auth = authClient();
    await new SupabaseAuthGateway(auth, client({ data: null, error: null })).signOut();
    expect(auth.signOut).toHaveBeenCalled();
  });
});

describe('SupabasePhotoGateway', () => {
  const storage = (answer: Awaited<ReturnType<SignedUrlClient['createSignedUrl']>> | Error): SignedUrlClient => ({
    createSignedUrl: vi.fn(async () => {
      if (answer instanceof Error) throw answer;
      return answer;
    }),
  });
  const photoRow = {
    id: 'p1', bucket_id: 'listing-photos', path: 'u2/copy.jpg', owner_id: 'u2', owner_display_name: 'Maryna',
    owner_is_suspended: false, priority: 0, created_at: '2026-11-02T10:00:00.000001Z',
    cursor_created_at: '2026-11-02T10:00:00.000001Z', hashed: true, hash_failed: false,
    duplicate_id: 'p0', duplicate_bucket_id: 'profile-photos', duplicate_path: 'u1/face.jpg', duplicate_owner_id: 'u1',
    duplicate_owner_display_name: null, duplicate_status: 'approved', duplicate_distance: 2,
  };

  it('maps the queue and its cursor', async () => {
    const rpc = client({ data: [photoRow, { ...photoRow, id: 'p2', priority: 1, duplicate_id: null, duplicate_bucket_id: null,
      duplicate_path: null, duplicate_owner_id: null, duplicate_status: null, duplicate_distance: null }], error: null });
    const gateway = new SupabasePhotoGateway(rpc, storage({ data: null, error: null }));
    const result = await gateway.photoQueue({ priority: 0, createdAt: '2026-11-01T00:00:00.000001Z', id: 'p0' }, 10);
    expect(rpc.rpc).toHaveBeenCalledWith('admin_photo_queue', {
      p_after_priority: 0, p_after_created_at: '2026-11-01T00:00:00.000001Z', p_after_id: 'p0', p_limit: 10,
    });
    expect(result.ok && result.value[0]).toMatchObject({
      id: 'p1', bucket: 'listing-photos', ownerDisplayName: 'Maryna', cursorCreatedAt: '2026-11-02T10:00:00.000001Z',
      duplicate: { id: 'p0', bucket: 'profile-photos', path: 'u1/face.jpg', ownerId: 'u1', ownerDisplayName: null, status: 'approved', distance: 2 },
    });
    expect(result.ok && result.value[1]?.duplicate).toBeNull();
    await gateway.photoQueue(null, 5);
    expect(rpc.rpc).toHaveBeenLastCalledWith('admin_photo_queue', { p_after_priority: null, p_after_created_at: null, p_after_id: null, p_limit: 5 });
  });

  it('decides a photo', async () => {
    const rpc = client({ data: null, error: null });
    await new SupabasePhotoGateway(rpc, storage({ data: null, error: null })).decidePhoto('p1', false, 'stolen');
    expect(rpc.rpc).toHaveBeenCalledWith('admin_decide_photo', { p_review_id: 'p1', p_approve: false, p_reason: 'stolen' });
  });

  it('creates short-lived signed links and maps failures', async () => {
    const ok = storage({ data: { signedUrl: 'https://x/signed' }, error: null });
    expect(await new SupabasePhotoGateway(client({ data: null, error: null }), ok).photoUrl('profile-photos', 'u/a.jpg'))
      .toEqual({ ok: true, value: 'https://x/signed' });
    expect(ok.createSignedUrl).toHaveBeenCalledWith('profile-photos', 'u/a.jpg', PHOTO_URL_SECONDS);
    const none = new SupabasePhotoGateway(client({ data: null, error: null }), storage({ data: null, error: null }));
    expect(await none.photoUrl('profile-photos', 'u/a.jpg')).toEqual({ ok: false, error: 'unexpected' });
    const denied = new SupabasePhotoGateway(client({ data: null, error: null }), storage({ data: null, error: { message: 'Object not found' } }));
    expect(await denied.photoUrl('profile-photos', 'u/a.jpg')).toEqual({ ok: false, error: 'unexpected' });
    const offline = new SupabasePhotoGateway(client({ data: null, error: null }), storage(new Error('Failed to fetch')));
    expect(await offline.photoUrl('profile-photos', 'u/a.jpg')).toEqual({ ok: false, error: 'network' });
  });
});

describe('SupabaseSignalGateway', () => {
  const base = {
    id: 's1', user_id: 'u1', display_name: 'Olena', is_suspended: false, occurrences: 2,
    created_at: '2026-11-02T10:00:00.000001Z', last_seen_at: '2026-11-02T11:00:00Z',
    cursor_created_at: '2026-11-02T10:00:00.000001Z', open_reports: 1,
  };

  it('maps each kind of evidence and the cursor', async () => {
    const rpc = client({ data: [
      { ...base, kind: 'request_burst', details: { requests: 11, minutes: 60 } },
      { ...base, id: 's2', kind: 'new_account_burst', details: {
        requests: 3, minutes: 60, account_hours: 2, same_text: { recipients: 3, days: 7, message: 'hello there' },
      } },
      { ...base, id: 's3', kind: 'contact_attempt', details: { attempts: 3, hours: 24, message: 'call me' } },
      { ...base, id: 's4', kind: 'link_in_text', details: { source: 'listing', message: 'www.myflat.pl' } },
      { ...base, id: 's5', kind: 'reports', details: { reporters: 2, days: 30 } },
    ], error: null });
    const gateway = new SupabaseSignalGateway(rpc);
    const result = await gateway.signalQueue({ createdAt: '2026-11-01T00:00:00.000001Z', id: 's0' }, 10);
    expect(rpc.rpc).toHaveBeenCalledWith('admin_signal_queue', {
      p_after_created_at: '2026-11-01T00:00:00.000001Z', p_after_id: 's0', p_limit: 10,
    });
    expect(result.ok && result.value.map((s) => s.evidence)).toEqual([
      { kind: 'request_burst', requests: 11, minutes: 60, sameText: null },
      {
        kind: 'new_account_burst', requests: 3, minutes: 60, accountHours: 2,
        sameText: { recipients: 3, days: 7, message: 'hello there' },
      },
      { kind: 'contact_attempt', attempts: 3, hours: 24, message: 'call me' },
      { kind: 'link_in_text', source: 'listing', message: 'www.myflat.pl' },
      { kind: 'reports', reporters: 2, days: 30 },
    ]);
    expect(result.ok && result.value[0]).toMatchObject({ userId: 'u1', occurrences: 2, openReports: 1, cursorCreatedAt: '2026-11-02T10:00:00.000001Z' });
    await gateway.signalQueue(null, 5);
    expect(rpc.rpc).toHaveBeenLastCalledWith('admin_signal_queue', { p_after_created_at: null, p_after_id: null, p_limit: 5 });
  });

  it('rejects details that do not match the kind', async () => {
    const rpc = client({ data: [{ ...base, kind: 'reports', details: { requests: 5 } }], error: null });
    expect(await new SupabaseSignalGateway(rpc).signalQueue(null, 5)).toEqual({ ok: false, error: 'unexpected' });
  });

  it('decides a signal', async () => {
    const rpc = client({ data: null, error: null });
    await new SupabaseSignalGateway(rpc).decideSignal('s1', true, 'spam');
    expect(rpc.rpc).toHaveBeenCalledWith('admin_decide_signal', { p_signal_id: 's1', p_confirm: true, p_reason: 'spam' });
  });
});

describe('SupabaseAccountLinkGateway', () => {
  const base = {
    id: 'l1', occurrences: 1, created_at: '2026-11-02T10:00:00.000001Z', last_seen_at: '2026-11-02T10:00:00Z',
    cursor_created_at: '2026-11-02T10:00:00.000001Z',
    a_id: 'u1', a_display_name: 'Olena', a_is_suspended: true, a_created_at: '2026-10-01T00:00:00Z',
    b_id: 'u2', b_display_name: null, b_is_suspended: false, b_created_at: '2026-11-01T00:00:00Z',
  };

  it('maps each kind of evidence and both accounts', async () => {
    const rpc = client({ data: [
      { ...base, kind: 'same_photo', evidence: { bucket: 'profile-photos', path: 'u2/a.jpg', other_bucket: 'listing-photos',
        other_path: 'u1/b.jpg', other_owner: 'u1', distance: 3 } },
      { ...base, id: 'l2', kind: 'same_listing_text', evidence: { length: 120 } },
      { ...base, id: 'l3', kind: 'same_device', evidence: {} },
    ], error: null });
    const gateway = new SupabaseAccountLinkGateway(rpc);
    const result = await gateway.linkQueue({ createdAt: '2026-11-01T00:00:00.000001Z', id: 'l0' }, 10);
    expect(rpc.rpc).toHaveBeenCalledWith('admin_link_queue', {
      p_after_created_at: '2026-11-01T00:00:00.000001Z', p_after_id: 'l0', p_limit: 10,
    });
    expect(result.ok && result.value.map((l) => l.evidence)).toEqual([
      { kind: 'same_photo', photo: { bucket: 'profile-photos', path: 'u2/a.jpg' },
        otherPhoto: { bucket: 'listing-photos', path: 'u1/b.jpg' }, distance: 3 },
      { kind: 'same_listing_text', length: 120 },
      { kind: 'same_device' },
    ]);
    expect(result.ok && result.value[0]?.accounts).toEqual([
      { id: 'u1', displayName: 'Olena', isSuspended: true, createdAt: new Date('2026-10-01T00:00:00Z') },
      { id: 'u2', displayName: null, isSuspended: false, createdAt: new Date('2026-11-01T00:00:00Z') },
    ]);
    await gateway.linkQueue(null, 5);
    expect(rpc.rpc).toHaveBeenLastCalledWith('admin_link_queue', { p_after_created_at: null, p_after_id: null, p_limit: 5 });
  });

  it('rejects evidence that does not match the kind', async () => {
    const rpc = client({ data: [{ ...base, kind: 'same_photo', evidence: { length: 3 } }], error: null });
    expect(await new SupabaseAccountLinkGateway(rpc).linkQueue(null, 5)).toEqual({ ok: false, error: 'unexpected' });
  });

  it('decides a link', async () => {
    const rpc = client({ data: null, error: null });
    await new SupabaseAccountLinkGateway(rpc).decideLink('l1', false, 'sisters');
    expect(rpc.rpc).toHaveBeenCalledWith('admin_decide_link', { p_link_id: 'l1', p_same_person: false, p_reason: 'sisters' });
  });
});

describe('SupabaseAnalyticsGateway', () => {
  it('reads the daily totals for a range', async () => {
    const rpc = client({ data: [{ day: '2026-11-29', metric: 'meeting_met', count: 2 }], error: null });
    const result = await new SupabaseAnalyticsGateway(rpc).dailyTotals('2026-11-23', '2026-11-29');
    expect(rpc.rpc).toHaveBeenCalledWith('admin_analytics', { p_from: '2026-11-23', p_to: '2026-11-29' });
    expect(result).toEqual({ ok: true, value: [{ day: '2026-11-29', metric: 'meeting_met', count: 2 }] });
  });

  it('rejects unknown metrics and malformed days', async () => {
    const unknown = client({ data: [{ day: '2026-11-29', metric: 'page_view', count: 2 }], error: null });
    expect(await new SupabaseAnalyticsGateway(unknown).dailyTotals('2026-11-23', '2026-11-29')).toEqual({ ok: false, error: 'unexpected' });
    const badDay = client({ data: [{ day: '29.11.2026', metric: 'sign_up', count: 2 }], error: null });
    expect(await new SupabaseAnalyticsGateway(badDay).dailyTotals('2026-11-23', '2026-11-29')).toEqual({ ok: false, error: 'unexpected' });
  });
});
