import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AppState } from 'react-native';

import { loadPaidMode } from '@/features/credits/use-paid-mode';

import { touchActivity } from './api';
import { reportActivity, shouldTouch } from './domain/activity';

/** Reports activity when she signs in and whenever the app comes to the foreground (at most hourly). */
export function useActivityHeartbeat(userId: string | null) {
  const { t, i18n } = useTranslation();
  const last = useRef<number | null>(null);

  useEffect(() => {
    if (!userId) return;
    last.current = null;
    const beat = () => {
      const now = Date.now();
      if (!shouldTouch(last.current, now)) return;
      last.current = now;
      void reportActivity({
        touch: touchActivity,
        notifyKept: (deleteAfter) =>
          void loadPaidMode().then((paid) =>
            Alert.alert(
              t('retention.keptTitle'),
              t(paid ? 'retention.kept' : 'retention.keptFree', { date: new Date(deleteAfter).toLocaleDateString(i18n.language) }),
            ),
          ),
        log: (message, detail) => console.warn(message, detail),
      });
    };
    beat();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') beat();
    });
    return () => sub.remove();
  }, [userId, t, i18n]);
}
