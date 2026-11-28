export const SIGNAL_KINDS = ['request_burst', 'new_account_burst', 'contact_attempt', 'link_in_text', 'reports'] as const;
export type SignalKind = (typeof SIGNAL_KINDS)[number];

/** The same text sent to several women. Never a signal on its own, only extra evidence for a burst. */
export interface SameText {
  readonly recipients: number;
  readonly days: number;
  readonly message: string;
}

/** What the database saw at the latest match. Never names the women who got the requests or who reported. */
export type SignalEvidence =
  | { readonly kind: 'request_burst'; readonly requests: number; readonly minutes: number; readonly sameText: SameText | null }
  | {
    readonly kind: 'new_account_burst';
    readonly requests: number;
    readonly minutes: number;
    /** Account age in hours when the burst was seen. */
    readonly accountHours: number;
    readonly sameText: SameText | null;
  }
  | { readonly kind: 'contact_attempt'; readonly attempts: number; readonly hours: number; readonly message: string }
  | { readonly kind: 'link_in_text'; readonly source: 'request' | 'listing'; readonly message: string }
  | { readonly kind: 'reports'; readonly reporters: number; readonly days: number };

/** An open suspicious-behaviour signal. It does not limit the account until a moderator confirms it. */
export interface BehaviourSignal {
  readonly id: string;
  readonly userId: string;
  readonly displayName: string | null;
  readonly isSuspended: boolean;
  readonly evidence: SignalEvidence;
  /** Times the pattern was seen while the signal was open. */
  readonly occurrences: number;
  readonly createdAt: Date;
  readonly lastSeenAt: Date;
  /** Exact `created_at` text, used only as a page cursor. */
  readonly cursorCreatedAt: string;
  readonly openReports: number;
}
