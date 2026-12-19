import * as Crypto from 'expo-crypto';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { supabase } from '@/lib/supabase';
import type {
  AvailabilitySlot,
  ConnectionRequest,
  ListingDraft,
  ListingStatus,
  ListingSummary,
  Meeting,
  MyAccount,
  ProfileUpdate,
  SearchFilters,
} from '@/lib/types';

/** Error codes raised by the database functions, e.g. `rate_limited`. */
export class ApiError extends Error {}

function fail(error: { message: string } | null): asserts error is null {
  if (error) throw new ApiError(error.message);
}

const nonEmpty = <T>(list: T[] | undefined): T[] | null => (list && list.length > 0 ? list : null);

export async function searchListings(f: SearchFilters): Promise<ListingSummary[]> {
  const { data, error } = await supabase.rpc('search_listings', {
    p_country: f.country || null,
    p_has_children: f.hasChildren ?? null,
    p_i_have_children: f.iHaveChildren ?? null,
    p_no_pets: f.noPets ?? null,
    p_no_smoking: f.noSmoking ?? null,
    p_age_bands: nonEmpty(f.ageBands),
    p_child_ages: nonEmpty(f.childAges),
    p_max_children: f.maxChildren ?? null,
    p_languages: nonEmpty(f.languages),
    p_living: nonEmpty(f.living),
    p_move_in: nonEmpty(f.moveIn),
    p_lat: f.lat ?? null,
    p_lng: f.lng ?? null,
    p_radius_km: f.radiusKm ?? null,
    p_sort: f.sort ?? 'newest',
    p_limit: 20,
    p_offset: f.offset ?? 0,
    p_met_in_video: f.metInVideo ?? null,
  });
  fail(error);
  return (data ?? []) as ListingSummary[];
}

export async function myAccount(): Promise<MyAccount | null> {
  const { data, error } = await supabase.rpc('my_account');
  fail(error);
  return (data as MyAccount | null) ?? null;
}

export async function sendRequest(listingId: string, message: string): Promise<string> {
  const { data, error } = await supabase.rpc('send_connection_request', {
    p_listing_id: listingId,
    p_message: message,
  });
  fail(error);
  return data as string;
}

/**
 * Tells the server that the contact filter stopped a request message, for the moderators'
 * suspicious-behaviour queue. Best effort: the member never sees a failure here.
 */
export async function recordBlockedMessage(message: string): Promise<void> {
  try {
    await supabase.rpc('record_blocked_request_message', { p_message: message });
  } catch {
    // the signal is optional; sending stays blocked either way
  }
}

export async function respondToRequest(requestId: string, accept: boolean): Promise<void> {
  const { error } = await supabase.rpc('respond_to_request', { p_request_id: requestId, p_accept: accept });
  fail(error);
}

export async function myRequests(): Promise<ConnectionRequest[]> {
  const { data, error } = await supabase
    .from('connection_requests')
    .select('id, listing_id, owner_id, requester_id, message, status, created_at')
    .order('created_at', { ascending: false })
    .limit(100);
  fail(error);
  return data ?? [];
}

export async function blockUser(me: string, other: string): Promise<void> {
  const { error } = await supabase.from('blocks').insert({ blocker_id: me, blocked_id: other });
  fail(error);
}

export type ReportReason =
  | 'is_man'
  | 'threat'
  | 'harassment'
  | 'stalking'
  | 'fake'
  | 'inappropriate'
  | 'underage'
  | 'scam'
  | 'other';

export async function report(input: {
  me: string;
  reportedId: string;
  reason: ReportReason;
  details?: string;
  listingId?: string;
  requestId?: string;
  meetingId?: string;
}): Promise<void> {
  const { error } = await supabase.from('reports').insert({
    reporter_id: input.me,
    reported_id: input.reportedId,
    reason: input.reason,
    details: input.details ?? '',
    listing_id: input.listingId ?? null,
    request_id: input.requestId ?? null,
    meeting_id: input.meetingId ?? null,
  });
  fail(error);
}

export async function getMyListing(me: string) {
  const { data, error } = await supabase.from('listings').select('*').eq('owner_id', me).maybeSingle();
  fail(error);
  return data;
}

/**
 * Saves her one listing: updates it, or creates it when she has none. Not an upsert: PostgREST's
 * upsert updates every column it sends, owner_id included, and members may not update owner_id
 * (init.sql grants), so the database refused every save (B46). `status` is what the row gets:
 * `active` publishes, `draft` or `paused` keeps it out of search (an automatic save on leaving the
 * editor keeps a paused listing paused).
 */
export async function saveMyListing(me: string, draft: ListingDraft, status: Exclude<ListingStatus, 'hidden'>): Promise<void> {
  const fields = {
    ...draft,
    country_code: draft.country_code.toUpperCase(),
    target_country_code: draft.target_country_code?.trim().toUpperCase() || null,
    target_city: draft.target_city?.trim() || null,
    status,
  };
  const update = () => supabase.from('listings').update(fields).eq('owner_id', me).select('id');
  const updated = await update();
  fail(updated.error);
  if ((updated.data ?? []).length > 0) return;
  const inserted = await supabase.from('listings').insert({ owner_id: me, ...fields });
  // Saved twice at once: the other save created it a moment ago, so update that one.
  if (inserted.error?.code === '23505') {
    fail((await update()).error);
    return;
  }
  fail(inserted.error);
}

/**
 * Stores her unsaved changes without ever changing the listing's status: it updates her row only
 * while it is a draft or paused (in one statement, so it cannot race a Publish or a Pause), and
 * creates a draft only when she has no listing yet. An active or hidden listing is left untouched.
 */
export async function autosaveMyListing(me: string, draft: ListingDraft): Promise<void> {
  const fields = {
    ...draft,
    country_code: draft.country_code.toUpperCase(),
    target_country_code: draft.target_country_code?.trim().toUpperCase() || null,
    target_city: draft.target_city?.trim() || null,
  };
  const updated = await supabase
    .from('listings')
    .update(fields)
    .eq('owner_id', me)
    .in('status', ['draft', 'paused'])
    .select('id');
  fail(updated.error);
  if ((updated.data ?? []).length > 0) return;
  const inserted = await supabase.from('listings').insert({ owner_id: me, ...fields, status: 'draft' });
  // She already has a listing that is active or hidden (or another save just created it): keep it as it is.
  if (inserted.error?.code === '23505') return;
  fail(inserted.error);
}

/**
 * Pauses the owner's active listing. The database then declines its open requests, refunds
 * the senders and cancels meetings booked through them (`end_requests_when_listing_inactive`).
 */
export async function pauseMyListing(me: string): Promise<void> {
  const { error } = await supabase.from('listings').update({ status: 'paused' }).eq('owner_id', me).eq('status', 'active');
  fail(error);
}

/**
 * Re-encodes the photo (which drops EXIF metadata such as GPS location), shrinks it,
 * and uploads it to the user's own folder in a private bucket. Returns the storage path.
 */
export async function uploadPhoto(
  me: string,
  bucket: 'listing-photos' | 'profile-photos',
  uri: string,
): Promise<string> {
  const rendered = await ImageManipulator.manipulate(uri).resize({ width: 1280, height: null }).renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
  const body = await (await fetch(saved.uri)).arrayBuffer();
  const path = `${me}/${Crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from(bucket).upload(path, body, { contentType: 'image/jpeg' });
  fail(error);
  return path;
}

/** Saves only the fields given; an empty name is stored as null. */
export async function updateProfile(me: string, update: Partial<ProfileUpdate>): Promise<void> {
  const patch: Record<string, unknown> = { ...update };
  if (update.display_name !== undefined) patch.display_name = update.display_name.trim() || null;
  const { error } = await supabase.from('profiles').update(patch).eq('id', me);
  fail(error);
}

/** Names of people the user has a request with (RLS hides everyone else). */
export async function displayNames(ids: string[]): Promise<Record<string, string>> {
  if (ids.length === 0) return {};
  const { data, error } = await supabase.from('profiles').select('id, display_name').in('id', ids);
  fail(error);
  return Object.fromEntries((data ?? []).map((p) => [p.id, p.display_name ?? '']));
}

/** Sets the face photo that listing owners see on incoming requests. */
export async function setProfilePhoto(me: string, path: string): Promise<void> {
  const { error } = await supabase.from('profiles').update({ photo_path: path }).eq('id', me);
  fail(error);
}

/** Short-lived links, so photos can't be hot-linked or scraped later. */
export async function signedPhotoUrls(bucket: string, paths: string[]): Promise<string[]> {
  if (paths.length === 0) return [];
  const { data, error } = await supabase.storage.from(bucket).createSignedUrls(paths, 300);
  fail(error);
  return (data ?? []).map((d) => d.signedUrl ?? '').filter(Boolean);
}

// --- Availability and meetings -------------------------------------------------------------

const SLOT_COLUMNS = 'id, owner_id, starts_at, ends_at';
const MEETING_COLUMNS = 'id, request_id, owner_id, requester_id, starts_at, ends_at, status';

/**
 * Future availability of a listing owner. RLS returns rows only to the owner herself and to
 * members whose request she accepted.
 */
export async function availability(ownerId: string): Promise<AvailabilitySlot[]> {
  const { data, error } = await supabase
    .from('availability_slots')
    .select(SLOT_COLUMNS)
    .eq('owner_id', ownerId)
    .gt('ends_at', new Date().toISOString())
    .order('starts_at');
  fail(error);
  return data ?? [];
}

export async function addSlot(me: string, startsAt: Date, endsAt: Date): Promise<void> {
  const { error } = await supabase
    .from('availability_slots')
    .insert({ owner_id: me, starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString() });
  fail(error);
}

export async function deleteSlot(id: string): Promise<void> {
  const { error } = await supabase.from('availability_slots').delete().eq('id', id);
  fail(error);
}

/**
 * Scheduled meetings whose room is still open: `joinClosesAfterMs` is the window from the
 * database rules (`meeting_rules`, see features/meeting-rules).
 */
export async function myMeetings(joinClosesAfterMs: number): Promise<Meeting[]> {
  const { data, error } = await supabase
    .from('meetings')
    .select(MEETING_COLUMNS)
    .eq('status', 'scheduled')
    .gt('starts_at', new Date(Date.now() - joinClosesAfterMs).toISOString())
    .order('starts_at')
    .limit(50);
  fail(error);
  return data ?? [];
}

/** Bookable start times, decided by the database (`bookable_starts`). */
export async function bookableStarts(requestId: string): Promise<Date[]> {
  const { data, error } = await supabase.rpc('bookable_starts', { p_request_id: requestId });
  fail(error);
  return ((data as string[] | null) ?? []).map((iso) => new Date(iso));
}

/** Credits the next booking for this request costs (0 or 1), by the rule `book_meeting` charges. */
export async function meetingPrice(requestId: string): Promise<number> {
  const { data, error } = await supabase.rpc('meeting_price', { p_request_id: requestId });
  fail(error);
  return (data as number | null) ?? 0;
}

/**
 * Books a meeting; the database reserves the window (`meeting_rules`) and charges a repeat meeting.
 * `price` is the price she saw and confirmed: if it no longer matches, the database refuses
 * with `price_changed` and charges nothing.
 */
export async function bookMeeting(requestId: string, startsAt: Date, price: number): Promise<string> {
  const { data, error } = await supabase.rpc('book_meeting', {
    p_request_id: requestId,
    p_starts_at: startsAt.toISOString(),
    p_expected_price: price,
  });
  fail(error);
  return data as string;
}

export async function cancelMeeting(id: string): Promise<void> {
  const { error } = await supabase.rpc('cancel_meeting', { p_meeting_id: id });
  fail(error);
}

/**
 * A personal link into the meeting's private video room (Edge Function `meeting-join`).
 * Throws ApiError with a code such as `too_early` or `meeting_over`.
 */
export async function joinMeeting(meetingId: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke('meeting-join', { body: { meeting_id: meetingId } });
  if (error) {
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new ApiError(body?.error ?? 'failed');
  }
  return (data as { url: string }).url;
}

/** Deletes photos and the account (Edge Function `delete-account`). */
export async function deleteAccount(): Promise<void> {
  const { error } = await supabase.functions.invoke('delete-account', { method: 'POST' });
  fail(error);
  await supabase.auth.signOut();
}
