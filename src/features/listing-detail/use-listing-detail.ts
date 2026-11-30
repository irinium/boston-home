import { useEffect, useState } from 'react';

import { fetchListingDetail } from './api';
import type { ListingDetail, ListingDetailSource } from './ports';

export type ListingDetailState =
  | { kind: 'idle' }
  | { kind: 'ready'; detail: ListingDetail | null }
  | { kind: 'rate_limited' }
  | { kind: 'failed' };

/** Loads owner and photo paths for trusted members; guests and untrusted accounts stay idle. */
export function useListingDetail(listingId: string, enabled: boolean, source: ListingDetailSource = fetchListingDetail) {
  const [state, setState] = useState<ListingDetailState>({ kind: 'idle' });

  useEffect(() => {
    if (!enabled) return;
    let current = true;
    source(listingId)
      .then((detail) => current && setState({ kind: 'ready', detail }))
      .catch((e: unknown) =>
        current && setState(e instanceof Error && e.message === 'rate_limited' ? { kind: 'rate_limited' } : { kind: 'failed' }),
      );
    return () => {
      current = false;
    };
  }, [listingId, enabled, source]);

  return state;
}
