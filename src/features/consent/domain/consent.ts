// Explicit consent (GDPR art. 9(2)(a)) to process what a listing reveals about her private life.
// It is separate from the community rules, never pre-ticked, stored with the Privacy Policy
// version she was shown, and can be withdrawn (which pauses the listing).

/** The Privacy Policy version this app shows; must match `app_settings.privacy_policy_version`. */
export const PRIVACY_POLICY_VERSION = 1;

export type ConsentStatus = {
  current_version: number;
  given: boolean;
  given_at: string | null;
  policy_version: number | null;
};

/** What the editor shows before publishing. */
export type ConsentNeed = 'none' | 'ask' | 'update_app';

export function consentNeed(status: ConsentStatus | null, appVersion = PRIVACY_POLICY_VERSION): ConsentNeed {
  if (status?.given) return 'none';
  // Unknown status: ask; the server refuses to publish without a consent anyway.
  if (!status || status.current_version === appVersion) return 'ask';
  return 'update_app';
}

/** Publishing is allowed once a consent is in force, or she ticked the box on purpose just now. */
export function canPublishWithConsent(need: ConsentNeed, ticked: boolean): boolean {
  return need === 'none' || (need === 'ask' && ticked);
}
