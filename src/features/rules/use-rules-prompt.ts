import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';

import { myRulesStatus } from './api';
import { rulesNeed } from './domain/rules';

/**
 * The disclaimer at app entry: once per sign-in, if she has not accepted the current rules
 * version, the rules screen opens. Actions stay gated by `useRulesGate` and the database.
 */
export function useRulesPrompt(signedIn: boolean): void {
  const router = useRouter();
  const asked = useRef(false);
  useEffect(() => {
    if (!signedIn) {
      asked.current = false;
      return;
    }
    if (asked.current) return;
    asked.current = true;
    myRulesStatus()
      .then((status) => {
        const need = rulesNeed(status);
        if (need !== 'none') router.push({ pathname: '/rules', params: { need } });
      })
      .catch(() => {});
  }, [signedIn, router]);
}
