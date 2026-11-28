// Supabase calls of the safety feature (kept out of the shared src/lib/api.ts).
import { supabase } from '@/lib/supabase';

/** RLS limits `meetings` to her own, so this asks whether she met `otherId` before. */
export async function hasMetBefore(otherId: string, beforeIso: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('meetings')
    .select('id')
    .eq('status', 'completed')
    .or(`owner_id.eq.${otherId},requester_id.eq.${otherId}`)
    .lt('starts_at', beforeIso)
    .limit(1);
  if (error) throw new Error(error.message);
  return (data ?? []).length > 0;
}
