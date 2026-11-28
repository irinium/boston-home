import type { RequestSettings } from './domain/settings';

/** Where the owner's request settings live. `load` gives null when she has no listing yet. */
export type RequestSettingsStore = {
  load(ownerId: string): Promise<RequestSettings | null>;
  save(ownerId: string, settings: RequestSettings): Promise<void>;
};
