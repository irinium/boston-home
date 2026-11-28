// Supabase calls of the data retention feature (kept out of the shared src/lib/api.ts).
import { supabase } from '@/lib/supabase';

/** Marks her active. Returns the deletion date of an inactivity warning it cancelled, or null. */
export async function touchActivity(): Promise<string | null> {
  const { data, error } = await supabase.rpc('touch_activity');
  if (error) throw new Error(error.message);
  return (data as string | null) ?? null;
}
