// Supabase calls for the after-meeting check-in.
import { supabase } from '@/lib/supabase';

export type CheckinAnswer = 'ok' | 'report' | 'block';

/** A past meeting she has not answered "Is everything OK?" for yet. */
export type PendingCheckin = { meeting_id: string; request_id: string; other_id: string; starts_at: string };

export class AfterMeetingError extends Error {}

function check(error: { message: string } | null): void {
  if (error) throw new AfterMeetingError(error.message);
}

export async function pendingCheckins(): Promise<PendingCheckin[]> {
  const { data, error } = await supabase.rpc('pending_meeting_checkins');
  check(error);
  return (data as PendingCheckin[] | null) ?? [];
}

export async function answerCheckin(meetingId: string, answer: CheckinAnswer): Promise<void> {
  const { error } = await supabase.rpc('answer_meeting_checkin', { p_meeting_id: meetingId, p_answer: answer });
  check(error);
}
