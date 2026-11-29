import { useRouter } from 'expo-router';
import { useCallback } from 'react';

import { myRulesStatus } from './api';
import { ensureRulesAccepted } from './domain/rules';

/** `ensure()` resolves true when the member may publish or send a request; otherwise it opens the rules. */
export function useRulesGate() {
  const router = useRouter();
  const ensure = useCallback(
    () =>
      ensureRulesAccepted({
        status: myRulesStatus,
        ask: (need) => router.push({ pathname: '/rules', params: { need } }),
      }),
    [router],
  );
  return { ensure };
}
