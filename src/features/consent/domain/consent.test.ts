import { canPublishWithConsent, consentNeed, PRIVACY_POLICY_VERSION } from './consent';

const status = (given: boolean, current_version = PRIVACY_POLICY_VERSION) => ({
  current_version,
  given,
  given_at: given ? '2026-11-28T00:00:00Z' : null,
  policy_version: given ? 1 : null,
});

it('needs nothing while a consent is in force, even after a policy change', () => {
  expect(consentNeed(status(true))).toBe('none');
  expect(consentNeed(status(true, 5))).toBe('none');
});

it('asks when none is given, or when the status is unknown', () => {
  expect(consentNeed(status(false))).toBe('ask');
  expect(consentNeed(null)).toBe('ask');
});

it('asks to update the app when the server shows another policy version', () => {
  expect(consentNeed(status(false, 2), 1)).toBe('update_app');
});

it('allows publishing only with a consent in force or a box ticked on purpose', () => {
  expect(canPublishWithConsent('none', false)).toBe(true);
  expect(canPublishWithConsent('ask', false)).toBe(false);
  expect(canPublishWithConsent('ask', true)).toBe(true);
  expect(canPublishWithConsent('update_app', true)).toBe(false);
});
