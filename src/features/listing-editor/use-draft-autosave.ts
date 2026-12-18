import { useEffect, useMemo, useRef } from 'react';
import { AppState } from 'react-native';

import type { ListingDraft } from '@/lib/types';

import { autosaveStatus, type EditorListingStatus } from './domain/autosave';

type Save = (draft: ListingDraft, status: 'draft' | 'paused') => Promise<void>;

/**
 * Stores her unsaved changes when the editor closes, however she leaves it (back button, swipe,
 * tab change), and when the app goes to the background (the system may close it there). It never
 * publishes, and a failure is ignored so leaving is never blocked. `markSaved` records what the database now holds; after she published or
 * paused, `stop` turns it off so the listing is not overwritten as a draft.
 */
export function useDraftAutosave(draft: ListingDraft, status: EditorListingStatus, save: Save) {
  const latest = useRef({ draft, status, save });
  useEffect(() => {
    latest.current = { draft, status, save };
  });
  const saved = useRef<ListingDraft>(draft);
  const stopped = useRef(false);

  useEffect(() => {
    const flush = () => {
      const { draft: current, status: known, save: store } = latest.current;
      const target = stopped.current ? null : autosaveStatus(known, current, saved.current);
      if (!target) return;
      store(current, target).then(
        () => {
          saved.current = current;
        },
        () => {},
      );
    };
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') flush();
    });
    return () => {
      subscription.remove();
      flush();
    };
  }, []);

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
