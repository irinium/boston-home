import type { ListingStatus } from './report';

export interface AccountSummary {
  readonly id: string;
  readonly displayName: string | null;
  readonly createdAt: Date;
  readonly verificationStatus: string;
  readonly isSuspended: boolean;
  readonly suspendedReason: string | null;
  readonly isAdmin: boolean;
  /** The signed-in moderator's own account: nobody moderates herself. */
  readonly isSelf: boolean;
  readonly listing: { readonly id: string; readonly status: ListingStatus; readonly title: string } | null;
  readonly openReports: number;
  readonly totalReports: number;
}

export interface AccountActions {
  readonly suspend: boolean;
  readonly unsuspend: boolean;
  readonly hideListing: boolean;
  readonly unhideListing: boolean;
}

const NONE: AccountActions = { suspend: false, unsuspend: false, hideListing: false, unhideListing: false };

/**
 * Which buttons the account panel offers. The database enforces the same rules. Another moderator
 * can be suspended (which also locks her out of the panel), but nobody can act on her own account.
 */
export function availableAccountActions(account: AccountSummary): AccountActions {
  if (account.isSelf) return NONE;
  const listing = account.listing;
  return {
    suspend: !account.isSuspended,
    unsuspend: account.isSuspended,
    hideListing: listing !== null && listing.status !== 'hidden',
    unhideListing: listing !== null && listing.status === 'hidden',
  };
}

/** Automatic suspensions from reports carry a machine reason such as `auto: report <id>`. */
export const isAutomaticSuspension = (reason: string | null): boolean => reason?.startsWith('auto:') ?? false;
