import { useEffect, useState } from 'react';

import { supabaseHiddenCountries } from './api';
import { sameCodes } from './domain/countries';
import type { HiddenCountries, HiddenCountriesStore } from './ports';

type State = { kind: 'loading' } | { kind: 'no_listing' } | { kind: 'failed' } | { kind: 'ready'; saved: HiddenCountries };

/** Loads the hidden countries, keeps an editable list and saves it. */
export function useHiddenCountries(ownerId: string, store: HiddenCountriesStore = supabaseHiddenCountries) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [codes, setCodesState] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let current = true;
    store
      .load(ownerId)
      .then((loaded) => {
        if (!current) return;
        setState(loaded ? { kind: 'ready', saved: loaded } : { kind: 'no_listing' });
        setCodesState(loaded?.codes ?? []);
      })
      .catch(() => current && setState({ kind: 'failed' }));
    return () => {
      current = false;
    };
  }, [ownerId, store, reload]);

  const dirty = state.kind === 'ready' && !sameCodes(state.saved.codes, codes);

  const setCodes = (next: string[]) => {
    setCodesState(next);
    setJustSaved(false);
  };

  const save = async () => {
    if (state.kind !== 'ready') return;
    setSaving(true);
    setSaveError(false);
    try {
      await store.save(ownerId, codes);
      setState({ kind: 'ready', saved: { ...state.saved, codes } });
      setJustSaved(true);
    } catch {
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  };

  const retry = () => {
    setState({ kind: 'loading' });
    setReload((n) => n + 1);
  };

  return { state, codes, setCodes, dirty, saving, saveError, justSaved, save, retry };
}
