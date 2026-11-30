import { useEffect, useState } from 'react';

import type { SearchFilters } from '@/lib/types';

import { supabaseSavedFilters } from './api';
import { MAX_SAVED_FILTERS, validName } from './domain/saved-filters';
import { type SavedFilter, SavedFiltersLimitError, type SavedFiltersStore } from './ports';

type State = { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; sets: SavedFilter[] };
export type SaveError = 'limit' | 'failed' | null;

/** Lists the member's saved filter sets, saves the current one and deletes sets. */
export function useSavedFilters(store: SavedFiltersStore = supabaseSavedFilters) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<SaveError>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let current = true;
    store
      .list()
      .then((sets) => current && setState({ kind: 'ready', sets }))
      .catch(() => current && setState({ kind: 'failed' }));
    return () => {
      current = false;
    };
  }, [store, reload]);

  const sets = state.kind === 'ready' ? state.sets : [];
  const full = sets.length >= MAX_SAVED_FILTERS;

  /** Saves the filters under a name; resolves to whether it worked. */
  const save = async (name: string, filters: SearchFilters): Promise<boolean> => {
    const clean = validName(name);
    if (!clean || state.kind !== 'ready') return false;
    setBusy(true);
    setError(null);
    try {
      const created = await store.create(clean, filters);
      setState((s) => (s.kind === 'ready' ? { kind: 'ready', sets: [created, ...s.sets] } : s));
      return true;
    } catch (e) {
      setError(e instanceof SavedFiltersLimitError ? 'limit' : 'failed');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    if (state.kind !== 'ready') return;
    setBusy(true);
    setError(null);
    try {
      await store.remove(id);
      setState((s) => (s.kind === 'ready' ? { kind: 'ready', sets: s.sets.filter((x) => x.id !== id) } : s));
    } catch {
      setError('failed');
    } finally {
      setBusy(false);
    }
  };

  const retry = () => {
    setState({ kind: 'loading' });
    setReload((n) => n + 1);
  };

  return { state, full, busy, error, save, remove, retry };
}
