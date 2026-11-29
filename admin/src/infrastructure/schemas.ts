import { z } from 'zod';

import type { AdminAccess } from '../domain/access';
import { ANALYTICS_METRICS, type DailyTotal } from '../domain/analytics';
import type { AccountSummary } from '../domain/account';
import { ACCOUNT_LINK_KINDS, type AccountLink, type LinkEvidence } from '../domain/accountLink';
import { MODERATION_ACTIONS, type AuditEntry } from '../domain/auditLog';
import { PHOTO_BUCKETS, type QueuedPhoto } from '../domain/photo';
import { SIGNAL_KINDS, type BehaviourSignal, type SignalEvidence } from '../domain/signal';
import { REPORT_REASONS, REPORT_STATUSES, type QueuedReport } from '../domain/report';

const timestamp = z.string().transform((value, ctx) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    ctx.addIssue({ code: 'custom', message: 'invalid timestamp' });
    return z.NEVER;
  }
  return date;
});
const listingStatus = z.enum(['draft', 'active', 'paused', 'hidden']);
const text = z.string().nullish().transform((value) => value ?? null);

const snapshot = z
  .object({
    display_name: text,
    listing: z.object({ title: text, about: text, looking_for: text }).nullish(),
    request_message: text,
  })
  .partial()
  .transform((s) => ({
    displayName: s.display_name ?? null,
    listingTitle: s.listing?.title ?? null,
    listingText: [s.listing?.about, s.listing?.looking_for].filter(Boolean).join('\n\n') || null,
    requestMessage: s.request_message ?? null,
  }));

const reportRow = z
  .object({
    id: z.string(),
    reason: z.enum(REPORT_REASONS),
    is_serious: z.boolean(),
    priority: z.number().int(),
    details: z.string(),
    snapshot,
    status: z.enum(REPORT_STATUSES),
    created_at: timestamp,
    cursor_created_at: z.string(),
    resolved_at: timestamp.nullable(),
    reported_id: z.string().nullable(),
    reported_display_name: text,
    reported_is_suspended: z.boolean(),
    listing_id: z.string().nullable(),
    listing_status: listingStatus.nullable(),
    open_reports_against: z.number().int(),
  })
  .transform((r): QueuedReport => ({
    id: r.id,
    reason: r.reason,
    isSerious: r.is_serious,
    priority: r.priority,
    details: r.details,
    snapshot: r.snapshot,
    status: r.status,
    createdAt: r.created_at,
    cursorCreatedAt: r.cursor_created_at,
    resolvedAt: r.resolved_at,
    reportedId: r.reported_id,
    reportedDisplayName: r.reported_display_name,
    reportedIsSuspended: r.reported_is_suspended,
    listingId: r.listing_id,
    listingStatus: r.listing_status,
    openReportsAgainst: r.open_reports_against,
  }));

export const reportQueueSchema = z.array(reportRow);

export const accountSchema = z
  .object({
    id: z.string(),
    display_name: text,
    created_at: timestamp,
    verification_status: z.string(),
    is_suspended: z.boolean(),
    suspended_reason: text,
    is_admin: z.boolean(),
    is_self: z.boolean(),
    listing: z.object({ id: z.string(), status: listingStatus, title: z.string() }).nullable(),
    open_reports: z.number().int(),
    total_reports: z.number().int(),
  })
  .transform((a): AccountSummary => ({
    id: a.id,
    displayName: a.display_name,
    createdAt: a.created_at,
    verificationStatus: a.verification_status,
    isSuspended: a.is_suspended,
    suspendedReason: a.suspended_reason,
    isAdmin: a.is_admin,
    isSelf: a.is_self,
    listing: a.listing,
    openReports: a.open_reports,
    totalReports: a.total_reports,
  }));

const auditRow = z
  .object({
    id: z.number().int(),
    admin_id: z.string().nullable(),
    action: z.enum(MODERATION_ACTIONS),
    target_user_id: z.string().nullable(),
    target_listing_id: z.string().nullable(),
    target_report_id: z.string().nullable(),
    reason: z.string(),
    details: z.record(z.string(), z.unknown()),
    created_at: timestamp,
  })
  .transform((e): AuditEntry => ({
    id: e.id,
    adminId: e.admin_id,
    action: e.action,
    targetUserId: e.target_user_id,
    targetListingId: e.target_listing_id,
    targetReportId: e.target_report_id,
    reason: e.reason,
    details: e.details,
    createdAt: e.created_at,
  }));

export const auditLogSchema = z.array(auditRow);

const photoRow = z
  .object({
    id: z.string(),
    bucket_id: z.enum(PHOTO_BUCKETS),
    path: z.string(),
    owner_id: z.string(),
    owner_display_name: text,
    owner_is_suspended: z.boolean(),
    priority: z.number().int(),
    created_at: timestamp,
    cursor_created_at: z.string(),
    hashed: z.boolean(),
    hash_failed: z.boolean(),
    duplicate_id: z.string().nullable(),
    duplicate_bucket_id: z.enum(PHOTO_BUCKETS).nullable(),
    duplicate_path: z.string().nullable(),
    duplicate_owner_id: z.string().nullable(),
    duplicate_owner_display_name: text,
    duplicate_status: z.enum(['pending', 'approved', 'rejected']).nullable(),
    duplicate_distance: z.number().int().nullable(),
  })
  .transform((p): QueuedPhoto => ({
    id: p.id,
    bucket: p.bucket_id,
    path: p.path,
    ownerId: p.owner_id,
    ownerDisplayName: p.owner_display_name,
    ownerIsSuspended: p.owner_is_suspended,
    priority: p.priority,
    createdAt: p.created_at,
    cursorCreatedAt: p.cursor_created_at,
    hashed: p.hashed,
    hashFailed: p.hash_failed,
    duplicate:
      p.duplicate_id && p.duplicate_bucket_id && p.duplicate_path && p.duplicate_owner_id && p.duplicate_status
        ? {
          id: p.duplicate_id,
          bucket: p.duplicate_bucket_id,
          path: p.duplicate_path,
          ownerId: p.duplicate_owner_id,
          ownerDisplayName: p.duplicate_owner_display_name,
          status: p.duplicate_status,
          distance: p.duplicate_distance ?? 0,
        }
        : null,
  }));

export const photoQueueSchema = z.array(photoRow);

const count = z.number().int().nonnegative();
const sameTextSchema = z.object({ recipients: count, days: count, message: z.string() }).optional();
const detailsSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('request_burst'), requests: count, minutes: count, same_text: sameTextSchema }),
  z.object({
    kind: z.literal('new_account_burst'), requests: count, minutes: count, account_hours: count, same_text: sameTextSchema,
  }),
  z.object({ kind: z.literal('contact_attempt'), attempts: count, hours: count, message: z.string() }),
  z.object({ kind: z.literal('link_in_text'), source: z.enum(['request', 'listing']), message: z.string() }),
  z.object({ kind: z.literal('reports'), reporters: count, days: count }),
]);

function toEvidence(d: z.infer<typeof detailsSchema>): SignalEvidence {
  switch (d.kind) {
    case 'request_burst':
      return { kind: d.kind, requests: d.requests, minutes: d.minutes, sameText: d.same_text ?? null };
    case 'new_account_burst':
      return {
        kind: d.kind, requests: d.requests, minutes: d.minutes, accountHours: d.account_hours,
        sameText: d.same_text ?? null,
      };
    default:
      return d;
  }
}

const signalRow = z
  .object({
    id: z.string(),
    user_id: z.string(),
    display_name: text,
    is_suspended: z.boolean(),
    kind: z.enum(SIGNAL_KINDS),
    occurrences: z.number().int().positive(),
    details: z.record(z.string(), z.unknown()),
    created_at: timestamp,
    last_seen_at: timestamp,
    cursor_created_at: z.string(),
    open_reports: count,
  })
  .transform((s, ctx): BehaviourSignal => {
    const evidence = detailsSchema.safeParse({ ...s.details, kind: s.kind });
    if (!evidence.success) {
      ctx.addIssue({ code: 'custom', message: 'invalid signal details' });
      return z.NEVER;
    }
    return {
      id: s.id,
      userId: s.user_id,
      displayName: s.display_name,
      isSuspended: s.is_suspended,
      evidence: toEvidence(evidence.data),
      occurrences: s.occurrences,
      createdAt: s.created_at,
      lastSeenAt: s.last_seen_at,
      cursorCreatedAt: s.cursor_created_at,
      openReports: s.open_reports,
    };
  });

export const signalQueueSchema = z.array(signalRow);

const photoBucket = z.enum(PHOTO_BUCKETS);
const linkEvidenceSchema: z.ZodType<LinkEvidence> = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('same_photo'), bucket: photoBucket, path: z.string(),
    other_bucket: photoBucket, other_path: z.string(), distance: count,
  }).transform((e): LinkEvidence => ({
    kind: 'same_photo',
    photo: { bucket: e.bucket, path: e.path },
    otherPhoto: { bucket: e.other_bucket, path: e.other_path },
    distance: e.distance,
  })),
  z.object({ kind: z.literal('same_listing_text'), length: count }),
  z.object({ kind: z.literal('same_device') }),
]);

const linkRow = z
  .object({
    id: z.string(),
    kind: z.enum(ACCOUNT_LINK_KINDS),
    evidence: z.record(z.string(), z.unknown()),
    occurrences: z.number().int().positive(),
    created_at: timestamp,
    last_seen_at: timestamp,
    cursor_created_at: z.string(),
    a_id: z.string(),
    a_display_name: text,
    a_is_suspended: z.boolean(),
    a_created_at: timestamp,
    b_id: z.string(),
    b_display_name: text,
    b_is_suspended: z.boolean(),
    b_created_at: timestamp,
  })
  .transform((l, ctx): AccountLink => {
    const evidence = linkEvidenceSchema.safeParse({ ...l.evidence, kind: l.kind });
    if (!evidence.success) {
      ctx.addIssue({ code: 'custom', message: 'invalid link evidence' });
      return z.NEVER;
    }
    return {
      id: l.id,
      evidence: evidence.data,
      occurrences: l.occurrences,
      createdAt: l.created_at,
      lastSeenAt: l.last_seen_at,
      cursorCreatedAt: l.cursor_created_at,
      accounts: [
        { id: l.a_id, displayName: l.a_display_name, isSuspended: l.a_is_suspended, createdAt: l.a_created_at },
        { id: l.b_id, displayName: l.b_display_name, isSuspended: l.b_is_suspended, createdAt: l.b_created_at },
      ],
    };
  });

export const linkQueueSchema = z.array(linkRow);

export const analyticsSchema = z.array(
  z
    .object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), metric: z.enum(ANALYTICS_METRICS), count: z.number().int().nonnegative() })
    .transform((r): DailyTotal => r),
);

export const whoamiSchema = z
  .object({ is_admin: z.boolean(), mfa_verified: z.boolean() })
  .transform((w): AdminAccess => ({ isAdmin: w.is_admin, mfaVerified: w.mfa_verified }));

/** Void RPCs answer null (or nothing at all). */
export const voidSchema = z.unknown().transform((): void => undefined);
