import { useCallback, useEffect, useState } from 'react';

import { giveListingConsent, myListingConsent, withdrawListingConsent } from './api';
import { canPublishWithConsent, consentNeed, PRIVACY_POLICY_VERSION, type ConsentStatus } from './domain/consent';

/**
 * Loads her consent status; `record()` stores a ticked consent right before publishing, and
 * `reload()` reads the status again, e.g. after the server found no consent in force.
 */
export function useListingConsent() {
  const [status, setStatus] = useState<ConsentStatus | null>(null);
  const [ticked, setTicked] = useState(false);

  const reload = useCallback(() => {
    myListingConsent()
      .then(setStatus)
      .catch(() => setStatus(null));
  }, []);
  useEffect(reload, [reload]);

  const need = consentNeed(status);

  const record = useCallback(async () => {
    if (need === 'none') return;
    await giveListingConsent(PRIVACY_POLICY_VERSION);
  }, [need]);

  const withdraw = useCallback(async () => {
    await withdrawListingConsent();
    setTicked(false);
    reload();
  }, [reload]);

  return { status, need, ticked, setTicked, canPublish: canPublishWithConsent(need, ticked), record, withdraw, reload };
}
