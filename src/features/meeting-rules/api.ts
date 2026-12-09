// Reads the meeting rules from the database once per app run.
import { supabase } from '@/lib/supabase';

import { parseMeetingRules, type MeetingRules } from './domain/rules';

let cached: Promise<MeetingRules> | null = null;

async function fetchRules(): Promise<MeetingRules> {
  const { data, error } = await supabase.rpc('meeting_rules');
  if (error) throw new Error(error.message);
  return parseMeetingRules(data);
}

/** The rules, read on first use and shared afterwards. A failed read is retried on the next call. */
export function loadMeetingRules(): Promise<MeetingRules> {
  if (!cached) {
    cached = fetchRules().catch((e) => {
      cached = null;
      throw e;
    });
  }
  return cached;
}

/** Forgets the cached rules, so the next call reads them again (tests). */
export function clearMeetingRules(): void {
  cached = null;
}
