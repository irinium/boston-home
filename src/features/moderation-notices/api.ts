// Supabase calls of the statement-of-reasons feature (B44, DSA art. 17).
import { supabase } from '@/lib/supabase';

export type Restriction = 'account_suspended' | 'listing_hidden';
export type ModerationNotice = {
  id: string;
  restriction: Restriction;
  ground: string;
  statement: string | null;
  automated: boolean;
  createdAt: string;
  liftedAt: string | null;
  /** When a moderator wrote the rule and the facts for an automatic decision. */
  reviewedAt: string | null;
};

type Row = {
  id: string;
  restriction: Restriction;
  ground: string;
  statement: string | null;
  automated: boolean;
  created_at: string;
  lifted_at: string | null;
  reviewed_at: string | null;
};

/** Her restrictions in force, and lifted ones for 30 days, newest first. */
export async function myModerationNotices(): Promise<ModerationNotice[]> {
  const { data, error } = await supabase.rpc('my_moderation_notices');
  if (error) throw new Error(error.message);
  return ((data as Row[] | null) ?? []).map((r) => ({
    id: r.id,
    restriction: r.restriction,
    ground: r.ground,
    statement: r.statement,
    automated: r.automated,
    createdAt: r.created_at,
    liftedAt: r.lifted_at,
    reviewedAt: r.reviewed_at,
  }));
}
