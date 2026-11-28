// Supabase calls of the community rules feature (kept out of the shared src/lib/api.ts).
import { supabase } from '@/lib/supabase';

import type { RulesStatus } from './domain/rules';

export class RulesError extends Error {}

export async function myRulesStatus(): Promise<RulesStatus> {
  const { data, error } = await supabase.rpc('my_rules_status');
  if (error) throw new RulesError(error.message);
  return data as RulesStatus;
}

/** Records that she is 18+ and accepts `version` of the rules. Throws RulesError (`rules_outdated`, ...). */
export async function acceptCommunityRules(version: number, adult: boolean): Promise<void> {
  const { error } = await supabase.rpc('accept_community_rules', { p_version: version, p_adult: adult });
  if (error) throw new RulesError(error.message);
}
