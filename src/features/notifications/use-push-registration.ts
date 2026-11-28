import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { pushLocale, routeFromPush } from './domain';
import { pushService } from './push-service';
import type { PushService } from './service';

/**
 * Registers this device for pushes once she is signed in (asking for the OS permission the
 * first time), forgets it whenever she is signed out (also when the session ends on its own),
 * and opens the right screen when she taps a push.
 */
export function usePushRegistration(userId: string | undefined, service: PushService = pushService) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const locale = pushLocale(i18n.language);
  const channelName = t('notifications.channel');

  useEffect(() => {
    if (!userId) return;
    // Best effort: without push the app still works, and the next launch tries again.
    service.register({ locale, channelName, ask: true }).catch(() => {});
  }, [userId, locale, channelName, service]);

  // SIGNED_OUT for any reason (sign-out elsewhere, expired or revoked session). Best effort:
  // the server also stops pushes to tokens whose session is no longer live.
  const signedInAs = useRef(userId);
  useEffect(() => {
    if (signedInAs.current && !userId) service.forget().catch(() => {});
    signedInAs.current = userId;
  }, [userId, service]);

  useEffect(() => {
    if (!service.supported()) return;
    return service.onOpen((data) => {
      const route = routeFromPush(data);
      if (route) router.push(route);
    });
  }, [router, service]);
}
