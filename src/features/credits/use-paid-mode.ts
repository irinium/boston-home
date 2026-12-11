import { useEffect, useState } from 'react';

import { supabase } from '@/lib/supabase';

/** Whether requests cost credits (`app_settings.paid_requests_enabled`), read once per app run. */
let cached: Promise<boolean> | null = null;

export function loadPaidMode(): Promise<boolean> {
  cached ??= Promise.resolve(supabase.from('app_settings').select('paid_requests_enabled').maybeSingle()).then(
    ({ data, error }) => {
      if (error) {
        cached = null; // try again on the next screen
        return false;
      }
      return data?.paid_requests_enabled === true;
    },
    () => {
      cached = null;
      return false;
    },
  );
  return cached;
}

/** For tests. */
export const resetPaidMode = () => {
  cached = null;
};

/**
 * True when the app charges credits. While it is loading or cannot be read the app shows no
 * credit or payment UI: the server still decides what a request costs and refuses one she cannot
 * pay for, so hiding the UI never lets anything through for free.
 */
export function usePaidMode(): boolean {
  const [paid, setPaid] = useState(false);
  useEffect(() => {
    let live = true;
    void loadPaidMode().then((value) => live && setPaid(value));
    return () => {
      live = false;
    };
  }, []);
  return paid;
}
