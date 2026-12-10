import type { AdminAccess, TotpEnrollment } from '../domain/access';
import type { DailyTotal, Day } from '../domain/analytics';
import type { AccountSummary } from '../domain/account';
import type { AccountLink } from '../domain/accountLink';
import type { AuditEntry } from '../domain/auditLog';
import type { PhotoBucket, QueuedPhoto } from '../domain/photo';
import type { ModerationErrorCode } from '../domain/errors';
import type { MemberNotice } from '../domain/memberNotice';
import type { Reason } from '../domain/reason';
import type { QueuedReport, ReportDecision, ReportStatus } from '../domain/report';
import type { Result } from '../domain/result';
import type { BehaviourSignal } from '../domain/signal';

export type GatewayResult<T> = Promise<Result<T, ModerationErrorCode>>;

/** Position after the last row of a page, in the database's triage order. */
export interface QueueCursor {
  readonly priority: number;
  /** Exact timestamp text from the database; a Date would drop the microseconds. */
  readonly createdAt: string;
  readonly id: string;
}

/** Position after the last row of a page ordered by creation time. */
export interface SignalCursor {
  readonly createdAt: string;
  readonly id: string;
}

export interface QueueQuery {
  readonly statuses: readonly ReportStatus[];
  readonly after: QueueCursor | null;
  readonly limit: number;
}

export interface AuditQuery {
  readonly beforeId: number | null;
  readonly targetUserId: string | null;
  readonly limit: number;
}

/** Driven port: everything the panel reads from or asks of the moderation backend. */
export interface ModerationGateway {
  reportQueue(query: QueueQuery): GatewayResult<QueuedReport[]>;
  account(userId: string): GatewayResult<AccountSummary>;
  suspendAccount(userId: string, reason: Reason, notice: MemberNotice): GatewayResult<void>;
  unsuspendAccount(userId: string, reason: Reason): GatewayResult<void>;
  hideListing(listingId: string, reason: Reason, notice: MemberNotice): GatewayResult<void>;
  unhideListing(listingId: string, reason: Reason): GatewayResult<void>;
  /** Adds the rule and the facts to a suspension already in force; the suspension does not change. */
  explainSuspension(userId: string, reason: Reason, notice: MemberNotice): GatewayResult<void>;
  /** Adds the rule and the facts to a listing already hidden; the listing does not change. */
  explainHiddenListing(listingId: string, reason: Reason, notice: MemberNotice): GatewayResult<void>;
  setReportStatus(reportId: string, status: ReportDecision, note: string): GatewayResult<void>;
  auditLog(query: AuditQuery): GatewayResult<AuditEntry[]>;
}

/** Driven port: the photo review queue and signed links to look at a photo. */
export interface PhotoGateway {
  photoQueue(after: QueueCursor | null, limit: number): GatewayResult<QueuedPhoto[]>;
  decidePhoto(reviewId: string, approve: boolean, reason: string): GatewayResult<void>;
  /** A short-lived signed URL; only moderators (aal2) may create one for other people's photos. */
  photoUrl(bucket: PhotoBucket, path: string): GatewayResult<string>;
}

export interface AdminSession {
  readonly userId: string;
  readonly email: string | null;
}

/** Driven port: email one-time-code sign-in plus a TOTP second factor. */
export interface AuthGateway {
  currentSession(): Promise<AdminSession | null>;
  sendCode(email: string): GatewayResult<void>;
  verifyCode(email: string, code: string): GatewayResult<AdminSession>;
  access(): GatewayResult<AdminAccess>;
  /** The id of the account's verified authenticator, or null when she has none yet. */
  verifiedTotpFactor(): GatewayResult<string | null>;
  enrollTotp(): GatewayResult<TotpEnrollment>;
  /** Raises the session to aal2 when the code is right. */
  verifyTotp(factorId: string, code: string): GatewayResult<void>;
  signOut(): Promise<void>;
}

/** Driven port: open suspicious-behaviour signals and the moderator's decision on them. */
export interface SignalGateway {
  signalQueue(after: SignalCursor | null, limit: number): GatewayResult<BehaviourSignal[]>;
  decideSignal(signalId: string, confirm: boolean, reason: string): GatewayResult<void>;
}

/** Driven port: open links between accounts that may belong to one woman. */
export interface AccountLinkGateway {
  linkQueue(after: SignalCursor | null, limit: number): GatewayResult<AccountLink[]>;
  decideLink(linkId: string, samePerson: boolean, reason: string): GatewayResult<void>;
}

/** Driven port: daily product totals (no per-account data). */
export interface AnalyticsGateway {
  dailyTotals(from: Day, to: Day): GatewayResult<DailyTotal[]>;
}
