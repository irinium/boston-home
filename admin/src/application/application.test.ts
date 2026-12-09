import { beforeEach, describe, expect, it } from 'vitest';

import { FakeAnalyticsGateway, FakeAuthGateway, FakeModerationGateway, FakePhotoGateway, FakeSignalGateway, FakeAccountLinkGateway, makeAccount, makeLink, makePhoto, makeReport, makeSignal } from '../../test/fakes';
import { AnalyticsService } from './analyticsService';
import { SignalService } from './signalService';
import { AccountLinkService } from './accountLinkService';
import { PhotoModerationService } from './photoModerationService';
import { AuthService } from './authService';
import { ModerationService, PAGE_SIZE } from './moderationService';

describe('ModerationService', () => {
  let gateway: FakeModerationGateway;
  let service: ModerationService;

  beforeEach(() => {
    gateway = new FakeModerationGateway();
    gateway.accounts.set('user-1', makeAccount());
    service = new ModerationService(gateway, 2);
  });

  it('uses 50 rows per page by default', () => {
    expect(PAGE_SIZE).toBe(50);
  });

  it('pages through the queue with a cursor and stops at the last page', async () => {
    gateway.reports = [1, 2, 3].map((day) => makeReport({ id: `r${day}`, createdAt: new Date(`2026-11-0${day}`) }));
    const first = await service.loadQueue(['open']);
    expect(first.ok && first.value.rows.map((r) => r.id)).toEqual(['r1', 'r2']);
    const cursor = first.ok ? first.value.next : null;
    expect(cursor).toEqual({ priority: 1, createdAt: '2026-11-02T00:00:00.000Z', id: 'r2' });
    const second = await service.loadQueue(['open'], cursor);
    expect(second.ok && second.value.rows.map((r) => r.id)).toEqual(['r3']);
    expect(second.ok && second.value.next).toBeNull();
  });

  it('passes gateway errors through', async () => {
    gateway.failWith = 'not_admin';
    expect(await service.loadQueue(['open'])).toEqual({ ok: false, error: 'not_admin' });
    expect(await service.loadAuditLog()).toEqual({ ok: false, error: 'not_admin' });
  });

  it('validates the reason before calling the backend', async () => {
    expect(await service.suspendAccount('user-1', ' x ', 'fake_profile', 'Your photos are stock images.')).toEqual({ ok: false, error: 'reason_required' });
    expect(gateway.calls).toEqual([]);
  });

  it('validates the rule and the text for the member before calling the backend', async () => {
    expect(await service.suspendAccount('user-1', 'fake photos', 'nonsense', 'x')).toEqual({ ok: false, error: 'invalid_ground' });
    expect(await service.suspendAccount('user-1', 'fake photos', 'fake_profile', '   ')).toEqual({ ok: false, error: 'statement_required' });
    expect(await service.hideListing('listing-1', 'phone', 'commerce', 'x'.repeat(1001))).toEqual({ ok: false, error: 'statement_too_long' });
    expect(gateway.calls).toEqual([]);
    expect((await service.suspendAccount('user-1', 'fake photos', 'fake_profile', '  Stock photos.  ')).ok).toBe(true);
    expect(gateway.notices).toEqual([{ ground: 'fake_profile', statement: 'Stock photos.' }]);
  });

  it('suspends and unsuspends with a trimmed reason', async () => {
    expect((await service.suspendAccount('user-1', '  fake photos  ', 'fake_profile', 'Your photos are stock images.')).ok).toBe(true);
    expect(gateway.accounts.get('user-1')?.suspendedReason).toBe('fake photos');
    expect(await service.suspendAccount('user-1', 'again', 'fake_profile', 'Your photos are stock images.')).toEqual({ ok: false, error: 'already_suspended' });
    expect((await service.unsuspendAccount('user-1', 'appeal accepted')).ok).toBe(true);
    expect(gateway.accounts.get('user-1')?.isSuspended).toBe(false);
  });

  it('hides and unhides a listing', async () => {
    expect((await service.hideListing('listing-1', 'contact details', 'commerce', 'Your listing has a phone number.')).ok).toBe(true);
    expect(gateway.accounts.get('user-1')?.listing?.status).toBe('hidden');
    expect((await service.unhideListing('listing-1', 'fixed now')).ok).toBe(true);
    expect(gateway.accounts.get('user-1')?.listing?.status).toBe('paused');
  });

  it('explains a restriction already in force, and only one in force', async () => {
    expect(await service.explainSuspension('user-1', 'checked', 'threats', 'Threats in requests.')).toEqual({ ok: false, error: 'not_suspended' });
    expect(await service.explainHiddenListing('listing-1', 'checked', 'commerce', 'A phone number.')).toEqual({ ok: false, error: 'not_hidden' });
    expect(await service.explainHiddenListing('missing', 'checked', 'commerce', 'A phone number.')).toEqual({ ok: false, error: 'listing_not_found' });
    expect(await service.explainSuspension('user-1', 'checked', 'threats', ' ')).toEqual({ ok: false, error: 'statement_required' });
    gateway.accounts.set('user-1', { ...gateway.accounts.get('user-1')!, isSuspended: true, suspendedReason: 'auto: report r1' });
    expect((await service.explainSuspension('user-1', ' checked ', 'threats', ' Threats in requests. ')).ok).toBe(true);
    expect(gateway.accounts.get('user-1')?.suspendedReason).toBe('auto: report r1');
    await service.hideListing('listing-1', 'contact details', 'commerce', 'Your listing has a phone number.');
    expect((await service.explainHiddenListing('listing-1', 'checked', 'commerce', 'A phone number.')).ok).toBe(true);
    expect(gateway.notices.at(-1)).toEqual({ ground: 'commerce', statement: 'A phone number.' });
    expect(gateway.log.map((e) => e.action)).toEqual(['explain_suspension', 'hide_listing', 'explain_hidden_listing']);
  });

  it('decides reports with an optional note', async () => {
    const report = makeReport();
    gateway.reports = [report];
    expect((await service.decideReport(report.id, 'resolved')).ok).toBe(true);
    expect(await service.decideReport(report.id, 'dismissed', 'x'.repeat(501))).toEqual({ ok: false, error: 'reason_too_long' });
    expect(gateway.reports[0]?.status).toBe('resolved');
  });

  it('pages the audit log by id', async () => {
    await service.suspendAccount('user-1', 'one', 'fake_profile', 'Your photos are stock images.');
    await service.unsuspendAccount('user-1', 'two');
    await service.suspendAccount('user-1', 'three', 'fake_profile', 'Your photos are stock images.');
    const first = await service.loadAuditLog();
    expect(first.ok && first.value.rows.map((e) => e.reason)).toEqual(['three', 'two']);
    const next = first.ok ? first.value.next : null;
    expect(next).toBe(2);
    const second = await service.loadAuditLog(next, 'user-1');
    expect(second.ok && second.value.rows.map((e) => e.reason)).toEqual(['one']);
    expect(second.ok && second.value.next).toBeNull();
  });

  it('loads an account', async () => {
    expect(await service.loadAccount('nobody')).toEqual({ ok: false, error: 'account_not_found' });
    expect((await service.loadAccount('user-1')).ok).toBe(true);
  });
});

describe('AuthService', () => {
  let gateway: FakeAuthGateway;
  let auth: AuthService;

  beforeEach(() => {
    gateway = new FakeAuthGateway();
    auth = new AuthService(gateway);
  });

  it('sends a code to a normalised email', async () => {
    expect(await auth.sendCode(' Admin@Example.org ')).toEqual({ ok: true, value: 'admin@example.org' });
    expect(gateway.sent).toEqual(['admin@example.org']);
  });

  it('rejects an invalid email without calling the backend', async () => {
    expect(await auth.sendCode('nope')).toEqual({ ok: false, error: 'invalid_email' });
    expect(gateway.sent).toEqual([]);
  });

  it('answers the same for unknown accounts, so nobody learns who is a member', async () => {
    gateway.sendError = 'unexpected';
    expect(await auth.sendCode('stranger@example.org')).toEqual({ ok: true, value: 'stranger@example.org' });
  });

  it('reports only a network failure when sending', async () => {
    gateway.sendError = 'network';
    expect(await auth.sendCode('admin@example.org')).toEqual({ ok: false, error: 'network' });
  });

  it('asks a new admin to set up an authenticator, then admits her', async () => {
    const step = await auth.verifyCode('admin@example.org', '123 456');
    expect(step.ok && step.value.kind).toBe('mfa_enroll');
    if (!step.ok || step.value.kind === 'ready') throw new Error('expected an MFA step');
    expect(await auth.verifyTotp(step.value, '000000')).toEqual({ ok: false, error: 'invalid_code' });
    expect(await auth.verifyTotp(step.value, 'abc')).toEqual({ ok: false, error: 'invalid_code' });
    expect(await auth.verifyTotp(step.value, '654321')).toEqual({ ok: true, value: { userId: 'id-admin@example.org', email: 'admin@example.org' } });
    expect(gateway.totpFactors.get('admin@example.org')).toBe('factor-1');
  });

  it('challenges an admin who already has an authenticator', async () => {
    gateway.totpFactors.set('admin@example.org', 'factor-9');
    const step = await auth.verifyCode('admin@example.org', '123456');
    expect(step).toEqual({ ok: true, value: { kind: 'mfa_challenge', session: { userId: 'id-admin@example.org', email: 'admin@example.org' }, factorId: 'factor-9' } });
    expect(gateway.enrolled).toEqual([]);
  });

  it('admits an aal2 session at once', async () => {
    gateway.session = { userId: 'a', email: 'admin@example.org' };
    gateway.mfaVerified = true;
    expect(await auth.restore()).toEqual({ kind: 'ready', session: { userId: 'a', email: 'admin@example.org' } });
  });

  it('refuses the session when the database still does not grant access after MFA', async () => {
    const step = await auth.verifyCode('admin@example.org', '123456');
    if (!step.ok || step.value.kind === 'ready') throw new Error('expected an MFA step');
    gateway.admins.clear();
    expect(await auth.verifyTotp(step.value, '654321')).toEqual({ ok: false, error: 'not_admin' });
    expect(gateway.signOuts).toBe(1);
  });

  it('passes on a failed access check after MFA', async () => {
    const step = await auth.verifyCode('admin@example.org', '123456');
    if (!step.ok || step.value.kind === 'ready') throw new Error('expected an MFA step');
    gateway.whoamiError = 'network';
    expect(await auth.verifyTotp(step.value, '654321')).toEqual({ ok: false, error: 'network' });
  });

  it('signs out when listing or enrolling factors fails', async () => {
    gateway.factorError = 'network';
    expect(await auth.verifyCode('admin@example.org', '123456')).toEqual({ ok: false, error: 'network' });
    gateway.factorError = null;
    gateway.enrollError = 'unexpected';
    expect(await auth.verifyCode('admin@example.org', '123456')).toEqual({ ok: false, error: 'unexpected' });
    expect(gateway.signOuts).toBe(2);
  });

  it('rejects a malformed or wrong code', async () => {
    expect(await auth.verifyCode('admin@example.org', 'abc')).toEqual({ ok: false, error: 'invalid_code' });
    expect(await auth.verifyCode('admin@example.org', '654321')).toEqual({ ok: false, error: 'invalid_code' });
  });

  it('signs a member who is not an admin straight out', async () => {
    expect(await auth.verifyCode('member@example.org', '123456')).toEqual({ ok: false, error: 'not_admin' });
    expect(gateway.signOuts).toBe(1);
    expect(gateway.session).toBeNull();
  });

  it('signs out when the admin check itself fails', async () => {
    gateway.whoamiError = 'network';
    expect(await auth.verifyCode('admin@example.org', '123456')).toEqual({ ok: false, error: 'network' });
    expect(gateway.signOuts).toBe(1);
  });

  it('restores a pending MFA step and drops non-admins', async () => {
    expect(await auth.restore()).toBeNull();
    gateway.session = { userId: 'a', email: 'admin@example.org' };
    expect((await auth.restore())?.kind).toBe('mfa_enroll');
    gateway.session = { userId: 'm', email: 'member@example.org' };
    expect(await auth.restore()).toBeNull();
    expect(gateway.signOuts).toBe(1);
  });

  it('signs out', async () => {
    await auth.signOut();
    expect(gateway.signOuts).toBe(1);
  });
});

describe('PhotoModerationService', () => {
  let gateway: FakePhotoGateway;
  let service: PhotoModerationService;

  beforeEach(() => {
    gateway = new FakePhotoGateway();
    service = new PhotoModerationService(gateway, 2);
  });

  it('pages with an exact cursor', async () => {
    gateway.photos = [1, 2, 3].map((d) => makePhoto({ id: `p${d}`, createdAt: new Date(`2026-11-0${d}`) }));
    const first = await service.loadQueue();
    expect(first.ok && first.value.next).toEqual({ priority: 1, createdAt: '2026-11-02T00:00:00.000Z', id: 'p2' });
    const second = await service.loadQueue(first.ok ? first.value.next : null);
    expect(second.ok && second.value.rows.map((p) => p.id)).toEqual(['p3']);
    expect(second.ok && second.value.next).toBeNull();
    gateway.failWith = 'not_admin';
    expect(await service.loadQueue()).toEqual({ ok: false, error: 'not_admin' });
  });

  it('needs a reason to reject but not to approve', async () => {
    gateway.photos = [makePhoto({ id: 'p1' }), makePhoto({ id: 'p2' })];
    expect(await service.reject('p1', ' x ')).toEqual({ ok: false, error: 'reason_required' });
    expect(await service.approve('p1', 'x'.repeat(501))).toEqual({ ok: false, error: 'reason_too_long' });
    expect((await service.reject('p1', '  stolen photo ')).ok).toBe(true);
    expect((await service.approve('p2')).ok).toBe(true);
    expect(gateway.decisions).toEqual([
      { id: 'p1', approve: false, reason: 'stolen photo' },
      { id: 'p2', approve: true, reason: '' },
    ]);
  });

  it('gets a signed link', async () => {
    expect(await service.photoUrl({ bucket: 'profile-photos', path: 'u/a.jpg' }))
      .toEqual({ ok: true, value: 'https://storage.test/profile-photos/u/a.jpg?token=x' });
  });
});

describe('SignalService', () => {
  let gateway: FakeSignalGateway;
  let service: SignalService;

  beforeEach(() => {
    gateway = new FakeSignalGateway();
    service = new SignalService(gateway, 2);
  });

  it('pages oldest first with an exact cursor', async () => {
    gateway.signals = [3, 1, 2].map((d) => makeSignal({ id: `s${d}`, createdAt: new Date(`2026-11-0${d}`) }));
    const first = await service.loadQueue();
    expect(first.ok && first.value.rows.map((s) => s.id)).toEqual(['s1', 's2']);
    expect(first.ok && first.value.next).toEqual({ createdAt: '2026-11-02T00:00:00.000Z', id: 's2' });
    const second = await service.loadQueue(first.ok ? first.value.next : null);
    expect(second.ok && second.value.rows.map((s) => s.id)).toEqual(['s3']);
    expect(second.ok && second.value.next).toBeNull();
    gateway.failWith = 'not_admin';
    expect(await service.loadQueue()).toEqual({ ok: false, error: 'not_admin' });
  });

  it('needs a reason for both decisions', async () => {
    gateway.signals = [makeSignal({ id: 's1' }), makeSignal({ id: 's2' })];
    expect(await service.confirm('s1', 'x')).toEqual({ ok: false, error: 'reason_required' });
    expect(await service.clear('s1', '')).toEqual({ ok: false, error: 'reason_required' });
    expect((await service.confirm('s1', ' spam ')).ok).toBe(true);
    expect((await service.clear('s2', 'a false alarm')).ok).toBe(true);
    expect(await service.clear('s2', 'again')).toEqual({ ok: false, error: 'signal_not_open' });
    expect(gateway.decisions).toEqual([
      { id: 's1', confirm: true, reason: 'spam' },
      { id: 's2', confirm: false, reason: 'a false alarm' },
    ]);
  });
});

describe('AccountLinkService', () => {
  it('pages, and needs a reason for both decisions', async () => {
    const gateway = new FakeAccountLinkGateway();
    const service = new AccountLinkService(gateway, 2);
    gateway.links = [1, 2, 3].map((d) => makeLink({ id: `l${d}`, createdAt: new Date(`2026-11-0${d}`) }));
    const first = await service.loadQueue();
    expect(first.ok && first.value.next).toEqual({ createdAt: '2026-11-02T00:00:00.000Z', id: 'l2' });
    const second = await service.loadQueue(first.ok ? first.value.next : null);
    expect(second.ok && second.value.rows.map((l) => l.id)).toEqual(['l3']);
    expect(second.ok && second.value.next).toBeNull();
    expect(await service.confirm('l1', '')).toEqual({ ok: false, error: 'reason_required' });
    expect((await service.confirm('l1', ' same face ')).ok).toBe(true);
    expect((await service.dismiss('l2', 'a common template')).ok).toBe(true);
    expect(gateway.decisions).toEqual([
      { id: 'l1', samePerson: true, reason: 'same face' },
      { id: 'l2', samePerson: false, reason: 'a common template' },
    ]);
    gateway.failWith = 'not_admin';
    expect(await service.loadQueue()).toEqual({ ok: false, error: 'not_admin' });
  });
});

describe('AnalyticsService', () => {
  it('asks for the last N UTC days including today and summarizes them', async () => {
    const gateway = new FakeAnalyticsGateway();
    gateway.rows = [{ day: '2026-11-29', metric: 'request_sent', count: 2 }];
    const service = new AnalyticsService(gateway, () => new Date('2026-11-29T23:59:00Z'));
    const result = await service.load(7);
    expect(gateway.calls).toEqual([{ from: '2026-11-23', to: '2026-11-29' }]);
    expect(result.ok && result.value.totals.request_sent).toBe(2);
    expect(result.ok && result.value.days).toHaveLength(7);
  });

  it('passes errors through', async () => {
    const gateway = new FakeAnalyticsGateway();
    gateway.failWith = 'network';
    expect(await new AnalyticsService(gateway).load(30)).toEqual({ ok: false, error: 'network' });
  });
});
