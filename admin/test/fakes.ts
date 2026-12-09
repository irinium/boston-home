import type { AccountLinkGateway, AdminSession, AnalyticsGateway, AuditQuery, AuthGateway, GatewayResult, ModerationGateway, PhotoGateway, QueueCursor, QueueQuery, SignalCursor, SignalGateway } from '../src/application/ports';
import type { DailyTotal, Day } from '../src/domain/analytics';
import type { PhotoBucket, QueuedPhoto } from '../src/domain/photo';
import type { BehaviourSignal } from '../src/domain/signal';
import type { AccountLink } from '../src/domain/accountLink';
import type { AdminAccess, TotpEnrollment } from '../src/domain/access';
import type { AccountSummary } from '../src/domain/account';
import type { AuditEntry, ModerationAction } from '../src/domain/auditLog';
import type { ModerationErrorCode } from '../src/domain/errors';
import type { MemberNotice } from '../src/domain/memberNotice';
import type { Reason } from '../src/domain/reason';
import type { QueuedReport, ReportDecision } from '../src/domain/report';
import { fail, ok } from '../src/domain/result';

let counter = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`;

// Mirrors public.is_serious_report_reason for the in-memory fake only.
const SERIOUS = new Set(['is_man', 'threat', 'stalking', 'underage']);

export function makeReport(overrides: Partial<QueuedReport> = {}): QueuedReport {
  const reason = overrides.reason ?? 'fake';
  const createdAt = overrides.createdAt ?? new Date('2026-11-01T10:00:00Z');
  const isSerious = SERIOUS.has(reason);
  return {
    id: uuid(),
    reason,
    isSerious,
    priority: isSerious ? 0 : 1,
    details: '',
    snapshot: { displayName: null, listingTitle: null, listingText: null, requestMessage: null },
    status: 'open',
    createdAt,
    cursorCreatedAt: createdAt.toISOString(),
    resolvedAt: null,
    reportedId: 'user-1',
    reportedDisplayName: 'Olena',
    reportedIsSuspended: false,
    listingId: 'listing-1',
    listingStatus: 'active',
    openReportsAgainst: 1,
    ...overrides,
  };
}

export function makeAccount(overrides: Partial<AccountSummary> = {}): AccountSummary {
  return {
    id: 'user-1',
    displayName: 'Olena',
    createdAt: new Date('2026-10-01T10:00:00Z'),
    verificationStatus: 'verified',
    isSuspended: false,
    suspendedReason: null,
    isAdmin: false,
    isSelf: false,
    listing: { id: 'listing-1', status: 'active', title: 'Квартира в Києві' },
    openReports: 1,
    totalReports: 2,
    ...overrides,
  };
}

/** In-memory stand-in for the admin RPCs, with the same rules the database enforces. */
export class FakeModerationGateway implements ModerationGateway {
  reports: QueuedReport[] = [];
  accounts = new Map<string, AccountSummary>();
  log: AuditEntry[] = [];
  notices: MemberNotice[] = [];
  failWith: ModerationErrorCode | null = null;
  readonly calls: string[] = [];

  async reportQueue(query: QueueQuery): GatewayResult<QueuedReport[]> {
    this.calls.push('reportQueue');
    if (this.failWith) return fail(this.failWith);
    const key = (r: { priority: number; cursorCreatedAt: string; id: string }) => [r.priority, r.cursorCreatedAt, r.id] as const;
    const compare = (a: readonly [number, string, string], b: readonly [number, string, string]) =>
      a[0] - b[0] || a[1].localeCompare(b[1]) || a[2].localeCompare(b[2]);
    const sorted = this.reports
      .filter((r) => query.statuses.includes(r.status))
      .sort((a, b) => compare(key(a), key(b)));
    const after = query.after;
    const start = after
      ? sorted.findIndex((r) => compare(key(r), [after.priority, after.createdAt, after.id]) > 0)
      : 0;
    return ok(start < 0 ? [] : sorted.slice(start, start + query.limit));
  }

  async account(userId: string): GatewayResult<AccountSummary> {
    this.calls.push('account');
    if (this.failWith) return fail(this.failWith);
    const account = this.accounts.get(userId);
    return account ? ok(account) : fail('account_not_found');
  }

  async suspendAccount(userId: string, reason: Reason, notice: MemberNotice): GatewayResult<void> {
    this.notices.push(notice);
    return this.updateAccount(userId, 'suspend_account', reason, (a) => {
      if (a.isSelf) return 'self_moderation';
      if (a.isSuspended) return 'already_suspended';
      return { ...a, isSuspended: true, suspendedReason: reason };
    });
  }

  async unsuspendAccount(userId: string, reason: Reason): GatewayResult<void> {
    return this.updateAccount(userId, 'unsuspend_account', reason, (a) =>
      a.isSuspended ? { ...a, isSuspended: false, suspendedReason: null } : 'not_suspended');
  }

  async hideListing(listingId: string, reason: Reason, notice: MemberNotice): GatewayResult<void> {
    this.notices.push(notice);
    return this.updateListing(listingId, 'hide_listing', reason, 'hidden');
  }

  async unhideListing(listingId: string, reason: Reason): GatewayResult<void> {
    return this.updateListing(listingId, 'unhide_listing', reason, 'paused');
  }

  async explainSuspension(userId: string, reason: Reason, notice: MemberNotice): GatewayResult<void> {
    this.notices.push(notice);
    return this.updateAccount(userId, 'explain_suspension', reason, (a) => {
      if (a.isSelf) return 'self_moderation';
      return a.isSuspended ? a : 'not_suspended';
    });
  }

  async explainHiddenListing(listingId: string, reason: Reason, notice: MemberNotice): GatewayResult<void> {
    this.notices.push(notice);
    this.calls.push('explain_hidden_listing');
    const account = [...this.accounts.values()].find((a) => a.listing?.id === listingId);
    if (!account?.listing) return fail('listing_not_found');
    if (account.listing.status !== 'hidden') return fail('not_hidden');
    this.record('explain_hidden_listing', reason, account.id);
    return ok(undefined);
  }

  async setReportStatus(reportId: string, status: ReportDecision, note: string): GatewayResult<void> {
    this.calls.push(`setReportStatus:${status}`);
    if (this.failWith) return fail(this.failWith);
    const report = this.reports.find((r) => r.id === reportId);
    if (!report) return fail('report_not_found');
    if (report.status === status) return fail('status_unchanged');
    this.reports = this.reports.map((r) => (r.id === reportId ? { ...r, status } : r));
    this.record('set_report_status', note, report.reportedId, { from: report.status, to: status });
    return ok(undefined);
  }

  async auditLog(query: AuditQuery): GatewayResult<AuditEntry[]> {
    this.calls.push('auditLog');
    if (this.failWith) return fail(this.failWith);
    return ok(this.log
      .filter((e) => query.beforeId === null || e.id < query.beforeId)
      .filter((e) => query.targetUserId === null || e.targetUserId === query.targetUserId)
      .sort((a, b) => b.id - a.id)
      .slice(0, query.limit));
  }

  private updateAccount(
    userId: string, action: ModerationAction, reason: string,
    change: (account: AccountSummary) => AccountSummary | ModerationErrorCode,
  ): GatewayResult<void> {
    this.calls.push(action);
    if (this.failWith) return Promise.resolve(fail(this.failWith));
    const account = this.accounts.get(userId);
    if (!account) return Promise.resolve(fail('account_not_found'));
    const next = change(account);
    if (typeof next === 'string') return Promise.resolve(fail(next));
    this.accounts.set(userId, next);
    this.record(action, reason, userId);
    return Promise.resolve(ok(undefined));
  }

  private updateListing(listingId: string, action: ModerationAction, reason: string, status: 'hidden' | 'paused'): GatewayResult<void> {
    this.calls.push(action);
    const account = [...this.accounts.values()].find((a) => a.listing?.id === listingId);
    if (!account?.listing) return Promise.resolve(fail('listing_not_found'));
    if ((status === 'hidden') === (account.listing.status === 'hidden')) {
      return Promise.resolve(fail(status === 'hidden' ? 'already_hidden' : 'not_hidden'));
    }
    this.accounts.set(account.id, { ...account, listing: { ...account.listing, status } });
    this.record(action, reason, account.id);
    return Promise.resolve(ok(undefined));
  }

  private record(action: ModerationAction, reason: string, userId: string | null, details: Record<string, unknown> = {}) {
    this.log.push({
      id: this.log.length + 1,
      adminId: 'admin-0001-aaaa',
      action,
      targetUserId: userId,
      targetListingId: null,
      targetReportId: null,
      reason,
      details,
      createdAt: new Date('2026-11-28T12:00:00Z'),
    });
  }
}

export class FakeAuthGateway implements AuthGateway {
  session: AdminSession | null = null;
  admins = new Set<string>(['admin@example.org']);
  validCode = '123456';
  validTotp = '654321';
  /** Sessions start at aal1; a correct TOTP raises them to aal2. */
  mfaVerified = false;
  /** Emails whose account already has a verified authenticator. */
  totpFactors = new Map<string, string>();
  sendError: ModerationErrorCode | null = null;
  whoamiError: ModerationErrorCode | null = null;
  factorError: ModerationErrorCode | null = null;
  enrollError: ModerationErrorCode | null = null;
  readonly sent: string[] = [];
  readonly enrolled: string[] = [];
  signOuts = 0;

  async currentSession() {
    return this.session;
  }

  async sendCode(email: string): GatewayResult<void> {
    if (this.sendError) return fail(this.sendError);
    this.sent.push(email);
    return ok(undefined);
  }

  async verifyCode(email: string, code: string): GatewayResult<AdminSession> {
    if (code !== this.validCode) return fail('invalid_code');
    this.session = { userId: `id-${email}`, email };
    return ok(this.session);
  }

  async access(): GatewayResult<AdminAccess> {
    if (this.whoamiError) return fail(this.whoamiError);
    const isAdmin = this.session?.email ? this.admins.has(this.session.email) : false;
    return ok({ isAdmin, mfaVerified: isAdmin && this.mfaVerified });
  }

  async verifiedTotpFactor(): GatewayResult<string | null> {
    if (this.factorError) return fail(this.factorError);
    return ok(this.session?.email ? this.totpFactors.get(this.session.email) ?? null : null);
  }

  async enrollTotp(): GatewayResult<TotpEnrollment> {
    if (this.enrollError) return fail(this.enrollError);
    const factorId = `factor-${this.enrolled.length + 1}`;
    this.enrolled.push(factorId);
    return ok({ factorId, qrCode: 'data:image/svg+xml;utf8,<svg/>', secret: 'JBSWY3DPEHPK3PXP' });
  }

  async verifyTotp(factorId: string, code: string): GatewayResult<void> {
    if (code !== this.validTotp) return fail('invalid_code');
    if (this.session?.email) this.totpFactors.set(this.session.email, factorId);
    this.mfaVerified = true;
    return ok(undefined);
  }

  async signOut() {
    this.signOuts += 1;
    this.session = null;
    this.mfaVerified = false;
  }
}

export function makePhoto(overrides: Partial<QueuedPhoto> = {}): QueuedPhoto {
  const createdAt = overrides.createdAt ?? new Date('2026-11-02T10:00:00Z');
  return {
    id: uuid(),
    bucket: 'listing-photos',
    path: 'user-1/a.jpg',
    ownerId: 'user-1',
    ownerDisplayName: 'Olena',
    ownerIsSuspended: false,
    priority: overrides.duplicate ? 0 : 1,
    createdAt,
    cursorCreatedAt: createdAt.toISOString(),
    hashed: true,
    hashFailed: false,
    duplicate: null,
    ...overrides,
  };
}

/** In-memory photo queue with the database's ordering and decision rules. */
export class FakePhotoGateway implements PhotoGateway {
  photos: QueuedPhoto[] = [];
  decisions: { id: string; approve: boolean; reason: string }[] = [];
  failWith: ModerationErrorCode | null = null;
  urlFails = new Set<string>();

  async photoQueue(after: QueueCursor | null, limit: number): GatewayResult<QueuedPhoto[]> {
    if (this.failWith) return fail(this.failWith);
    const key = (p: { priority: number; cursorCreatedAt: string; id: string }) => `${p.priority}|${p.cursorCreatedAt}|${p.id}`;
    const sorted = [...this.photos].sort((a, b) => key(a).localeCompare(key(b)));
    const start = after ? sorted.findIndex((p) => key(p) > `${after.priority}|${after.createdAt}|${after.id}`) : 0;
    return ok(start < 0 ? [] : sorted.slice(start, start + limit));
  }

  async decidePhoto(reviewId: string, approve: boolean, reason: string): GatewayResult<void> {
    if (this.failWith) return fail(this.failWith);
    if (!this.photos.some((p) => p.id === reviewId)) return fail('photo_not_pending');
    this.decisions.push({ id: reviewId, approve, reason });
    this.photos = this.photos.filter((p) => p.id !== reviewId);
    return ok(undefined);
  }

  async photoUrl(bucket: PhotoBucket, path: string): GatewayResult<string> {
    return this.urlFails.has(path) ? fail('network') : ok(`https://storage.test/${bucket}/${path}?token=x`);
  }
}

export function makeSignal(overrides: Partial<BehaviourSignal> = {}): BehaviourSignal {
  const createdAt = overrides.createdAt ?? new Date('2026-11-02T10:00:00Z');
  return {
    id: uuid(),
    userId: 'user-1',
    displayName: 'Olena',
    isSuspended: false,
    evidence: { kind: 'request_burst', requests: 11, minutes: 60, sameText: null },
    occurrences: 1,
    createdAt,
    lastSeenAt: createdAt,
    cursorCreatedAt: createdAt.toISOString(),
    openReports: 0,
    ...overrides,
  };
}

/** In-memory signal queue, oldest first, with the database's decision rules. */
export class FakeSignalGateway implements SignalGateway {
  signals: BehaviourSignal[] = [];
  decisions: { id: string; confirm: boolean; reason: string }[] = [];
  failWith: ModerationErrorCode | null = null;

  async signalQueue(after: SignalCursor | null, limit: number): GatewayResult<BehaviourSignal[]> {
    if (this.failWith) return fail(this.failWith);
    const key = (s: { cursorCreatedAt: string; id: string }) => `${s.cursorCreatedAt}|${s.id}`;
    const sorted = [...this.signals].sort((a, b) => key(a).localeCompare(key(b)));
    const rows = after ? sorted.filter((s) => key(s) > `${after.createdAt}|${after.id}`) : sorted;
    return ok(rows.slice(0, limit));
  }

  async decideSignal(signalId: string, confirm: boolean, reason: string): GatewayResult<void> {
    if (this.failWith) return fail(this.failWith);
    if (!this.signals.some((s) => s.id === signalId)) return fail('signal_not_open');
    this.decisions.push({ id: signalId, confirm, reason });
    this.signals = this.signals.filter((s) => s.id !== signalId);
    return ok(undefined);
  }
}

export function makeLink(overrides: Partial<AccountLink> = {}): AccountLink {
  const createdAt = overrides.createdAt ?? new Date('2026-11-02T10:00:00Z');
  return {
    id: uuid(),
    evidence: { kind: 'same_device' },
    occurrences: 1,
    createdAt,
    lastSeenAt: createdAt,
    cursorCreatedAt: createdAt.toISOString(),
    accounts: [
      { id: 'user-1', displayName: 'Olena', isSuspended: false, createdAt: new Date('2026-10-01') },
      { id: 'user-2', displayName: 'Maryna', isSuspended: false, createdAt: new Date('2026-11-01') },
    ],
    ...overrides,
  };
}

/** In-memory link queue, oldest first, with the database's decision rules. */
export class FakeAccountLinkGateway implements AccountLinkGateway {
  links: AccountLink[] = [];
  decisions: { id: string; samePerson: boolean; reason: string }[] = [];
  failWith: ModerationErrorCode | null = null;

  async linkQueue(after: SignalCursor | null, limit: number): GatewayResult<AccountLink[]> {
    if (this.failWith) return fail(this.failWith);
    const key = (l: { cursorCreatedAt: string; id: string }) => `${l.cursorCreatedAt}|${l.id}`;
    const sorted = [...this.links].sort((a, b) => key(a).localeCompare(key(b)));
    const rows = after ? sorted.filter((l) => key(l) > `${after.createdAt}|${after.id}`) : sorted;
    return ok(rows.slice(0, limit));
  }

  async decideLink(linkId: string, samePerson: boolean, reason: string): GatewayResult<void> {
    if (this.failWith) return fail(this.failWith);
    if (!this.links.some((l) => l.id === linkId)) return fail('link_not_open');
    this.decisions.push({ id: linkId, samePerson, reason });
    this.links = this.links.filter((l) => l.id !== linkId);
    return ok(undefined);
  }
}

/** In-memory daily totals; returns the rows inside the asked range like admin_analytics. */
export class FakeAnalyticsGateway implements AnalyticsGateway {
  rows: DailyTotal[] = [];
  calls: { from: Day; to: Day }[] = [];
  failWith: ModerationErrorCode | null = null;

  async dailyTotals(from: Day, to: Day): GatewayResult<DailyTotal[]> {
    this.calls.push({ from, to });
    if (this.failWith) return fail(this.failWith);
    return ok(this.rows.filter((r) => r.day >= from && r.day <= to));
  }
}
