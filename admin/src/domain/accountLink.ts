import type { PhotoRef } from './photo';

export const ACCOUNT_LINK_KINDS = ['same_photo', 'same_listing_text', 'same_device'] as const;
export type AccountLinkKind = (typeof ACCOUNT_LINK_KINDS)[number];

/** What tied the two accounts together at the latest detection. */
export type LinkEvidence =
  | { readonly kind: 'same_photo'; readonly photo: PhotoRef; readonly otherPhoto: PhotoRef; readonly distance: number }
  | { readonly kind: 'same_listing_text'; readonly length: number }
  | { readonly kind: 'same_device' };

export interface LinkedAccount {
  readonly id: string;
  readonly displayName: string | null;
  readonly isSuspended: boolean;
  readonly createdAt: Date;
}

/** Two accounts that may belong to one woman. A link only flags; a moderator decides. */
export interface AccountLink {
  readonly id: string;
  readonly evidence: LinkEvidence;
  readonly occurrences: number;
  readonly createdAt: Date;
  readonly lastSeenAt: Date;
  /** Exact `created_at` text, used only as a page cursor. */
  readonly cursorCreatedAt: string;
  readonly accounts: readonly [LinkedAccount, LinkedAccount];
}

/** A suspended account linked to an active one may be ban evasion: show that first on the card. */
export function isPossibleEvasion(link: AccountLink): boolean {
  const [a, b] = link.accounts;
  return a.isSuspended !== b.isSuspended;
}
