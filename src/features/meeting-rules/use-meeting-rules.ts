import { useEffect, useState } from 'react';

import { loadMeetingRules } from './api';
import type { MeetingRules } from './domain/rules';

/** The meeting rules, or null while they load or when they could not be read. */
export function useMeetingRules(load: () => Promise<MeetingRules> = loadMeetingRules): MeetingRules | null {
  const [rules, setRules] = useState<MeetingRules | null>(null);
  useEffect(() => {
    let active = true;
    load()
      .then((next) => active && setRules(next))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [load]);
  return rules;
}
