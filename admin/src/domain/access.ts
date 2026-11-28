/** What the database says about the signed-in account (`admin_whoami`). */
export interface AdminAccess {
  /** In admin_users and not suspended. */
  readonly isAdmin: boolean;
  /** The session passed the second factor (JWT aal2). The admin RPCs refuse anything less. */
  readonly mfaVerified: boolean;
}

export interface TotpEnrollment {
  readonly factorId: string;
  /** SVG data URI to scan with an authenticator app. */
  readonly qrCode: string;
  /** The same secret as text, for typing in by hand. */
  readonly secret: string;
}
