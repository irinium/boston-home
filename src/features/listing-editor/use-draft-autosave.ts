import { useEffect, useMemo, useRef } from 'react';

import type { ListingDraft } from '@/lib/types';

import { autosaveStatus, type EditorListingStatus } from './domain/autosave';

type Save = (draft: ListingDraft, status: 'draft' | 'paused') => Promise<void>;

/**
 * Stores her unsaved changes when the editor closes, however she leaves it (back button, swipe,
 * tab change). It runs once, on unmount, never publishes, and a failure is ignored so leaving
 * is never blocked. `markSaved` records what the database now holds; after she published or
 * paused, `stop` turns it off so the listing is not overwritten as a draft.
 */
export function useDraftAutosave(draft: ListingDraft, status: EditorListingStatus, save: Save) {
  const latest = useRef({ draft, status, save });
  useEffect(() => {
    latest.current = { draft, status, save };
  });
  const saved = useRef<ListingDraft>(draft);
  const stopped = useRef(false);

  useEffect(
    () => () => {
      const { draft: current, status: known, save: store } = latest.current;
      const target = stopped.current ? null : autosaveStatus(known, current, saved.current);
      if (target) store(current, target).catch(() => {});
    },
    [],
  );

  return useMemo(
    () => ({
      markSaved: (value: ListingDraft) => {
        saved.current = value;
      },
      stop: () => {
        stopped.current = true;
      },
    }),
    [],
  );
}
