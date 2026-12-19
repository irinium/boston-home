// Supabase calls for the sender's card on incoming requests (B51).
import { supabase } from '@/lib/supabase';
import type { AgeBand } from '@/lib/types';

/** Who sent a request to her listing, as incoming_request_senders() returns it. */
export type RequestSender = {
  request_id: string;
  requester_id: string;
  display_name: string | null;
  age_band: AgeBand | null;
  languages: string[] | null;
  /** Only an approved photo in her own folder; null otherwise. */
  photo_path: string | null;
  /** From her own listing while it is active or paused; null otherwise. */
  country_code: string | null;
  city: string | null;
};

export class RequestSenderError extends Error {}

export async function incomingRequestSenders(): Promise<RequestSender[]> {
  const { data, error } = await supabase.rpc('incoming_request_senders');
  if (error) throw new RequestSenderError(error.message);
  return (data as RequestSender[] | null) ?? [];
}

/** Short-lived links to the senders' approved photos, keyed by path; a photo that fails is left out. */
export async function signedSenderPhotos(paths: string[]): Promise<Record<string, string>> {
  if (paths.length === 0) return {};
  const { data, error } = await supabase.storage.from('profile-photos').createSignedUrls(paths, 300);
  if (error) throw new RequestSenderError(error.message);
  return Object.fromEntries(
    (data ?? []).filter((d) => d.path && d.signedUrl).map((d) => [d.path as string, d.signedUrl as string]),
  );
}
