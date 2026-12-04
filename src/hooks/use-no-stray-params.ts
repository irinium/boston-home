import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';

/**
 * Drops search params from the address of a screen that takes none. A guest sent away from a
 * member-only screen (for example /request/l1) lands on the listings with that screen's params
 * still in the address (/?listingId=l1); this clears them.
 */
export function useNoStrayParams() {
  const params = useLocalSearchParams();
  const router = useRouter();
  const keys = Object.keys(params).sort().join(',');

  useEffect(() => {
    if (!keys) return;
    router.setParams(Object.fromEntries(keys.split(',').map((key) => [key, undefined])));
  }, [keys, router]);
}
