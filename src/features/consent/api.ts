// Supabase calls of the listing consent feature (kept out of the shared src/lib/api.ts).
import { supabase } from '@/lib/supabase';

import type { ConsentStatus } from './domain/consent';

export class ConsentError extends Error {}

export async function myListingConsent(): Promise<ConsentStatus> {
  const { data, error } = await supabase.rpc('my_listing_consent');
  if (error) throw new ConsentError(error.message);
  return data as ConsentStatus;
}

/** Records her consent to `version` of the Privacy Policy. Throws ConsentError (`policy_outdated`, ...). */
export async function giveListingConsent(version: number): Promise<void> {
  const { error } = await supabase.rpc('give_listing_consent', { p_version: version });
  if (error) throw new ConsentError(error.message);
}

/** Withdraws the consent in force and pauses her listing. Resolves whether one was in force. */
export async function withdrawListingConsent(): Promise<boolean> {
  const { data, error } = await supabase.rpc('withdraw_listing_consent');
  if (error) throw new ConsentError(error.message);
  return data === true;
}
