export const REPORT_REASONS = [
  'is_man', 'threat', 'harassment', 'stalking', 'fake', 'inappropriate', 'underage', 'scam', 'other',
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_STATUSES = ['open', 'reviewing', 'resolved', 'dismissed'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

/** Statuses a moderator can move a report to (reopening is not allowed). */
export type ReportDecision = Exclude<ReportStatus, 'open'>;

export type ListingStatus = 'draft' | 'active' | 'paused' | 'hidden';

export interface ReportSnapshot {
  readonly displayName: string | null;
  readonly listingTitle: string | null;
  readonly listingText: string | null;
  readonly requestMessage: string | null;
}

export interface QueuedReport {
  readonly id: string;
  readonly reason: ReportReason;
  /** Decided by the database (`is_serious_report_reason`), the single source of the rule. */
  readonly isSerious: boolean;
  /** Triage rank from the database: 0 for serious reports, 1 for the rest. */
  readonly priority: number;
  readonly details: string;
  readonly snapshot: ReportSnapshot;
  readonly status: ReportStatus;
  readonly createdAt: Date;
  /** `created_at` exactly as the database stores it (microseconds), used only as a page cursor. */
  readonly cursorCreatedAt: string;
  readonly resolvedAt: Date | null;
  readonly reportedId: string | null;
  readonly reportedDisplayName: string | null;
  readonly reportedIsSuspended: boolean;
  readonly listingId: string | null;
  readonly listingStatus: ListingStatus | null;
  readonly openReportsAgainst: number;
}

export const isClosed = (status: ReportStatus): boolean => status === 'resolved' || status === 'dismissed';

/** Decisions that make sense from the current status; mirrors `admin_set_report_status`. */
export function availableDecisions(status: ReportStatus): readonly ReportDecision[] {
  switch (status) {
    case 'open':
      return ['reviewing', 'resolved', 'dismissed'];
    case 'reviewing':
      return ['resolved', 'dismissed'];
    case 'resolved':
      return ['dismissed'];
    case 'dismissed':
      return ['resolved'];
  }
}

/** Merges a new page into the loaded rows, dropping duplicates by id (a row can shift between pages). */
export function mergePage<T extends { readonly id: string | number }>(loaded: readonly T[], page: readonly T[]): T[] {
  const seen = new Set(loaded.map((row) => row.id));
  return [...loaded, ...page.filter((row) => !seen.has(row.id))];
}
