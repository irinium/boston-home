import { useEffect, useState } from 'react';

import { type RequestSettings, sameSettings } from './domain/settings';
import type { RequestSettingsStore } from './ports';
import { supabaseRequestSettings } from './api';

type State =
  | { kind: 'loading' }
  | { kind: 'no_listing' }
  | { kind: 'failed' }
  | { kind: 'ready'; saved: RequestSettings };

/** Loads the owner's settings, keeps an editable draft and saves it. */
export function useRequestSettings(ownerId: string, store: RequestSettingsStore = supabaseRequestSettings) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [draft, setDraftState] = useState<RequestSettings | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let current = true;
    store
      .load(ownerId)
      .then((settings) => {
        if (!current) return;
        setState(settings ? { kind: 'ready', saved: settings } : { kind: 'no_listing' });
        setDraftState(settings);
      })
      .catch(() => current && setState({ kind: 'failed' }));
    return () => {
      current = false;
    };
  }, [ownerId, store, reload]);

  const dirty = state.kind === 'ready' && draft !== null && !sameSettings(state.saved, draft);

  const setDraft = (next: RequestSettings) => {
    setDraftState(next);
    setJustSaved(false);
  };

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    setSaveError(false);
    try {
      await store.save(ownerId, draft);
      setState({ kind: 'ready', saved: draft });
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

  return { state, draft, setDraft, dirty, saving, saveError, justSaved, save, retry };
}
