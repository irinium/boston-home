// Whether the guest has gone past the welcome screen in this run of the app. Not stored: a guest
// who opens the app again sees it again, and a signed-in member never does.
import { useSyncExternalStore } from 'react';

let done = false;
const listeners = new Set<() => void>();

export function finishWelcome() {
  done = true;
  listeners.forEach((listener) => listener());
}

export function useWelcomeDone(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => done,
  );
}

/** Tests only: back to a fresh start. */
export function resetWelcome() {
  done = false;
}
