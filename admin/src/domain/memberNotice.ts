import type { ModerationErrorCode } from './errors';
import { fail, ok, type Result } from './result';

/** The rules a suspension or a hidden listing can rest on; the member app shows each one's text. */
export const GROUNDS = [
  'not_a_woman', 'threats', 'harassment', 'stalking', 'fake_profile', 'inappropriate_content',
  'underage', 'scam', 'commerce', 'child_photos', 'other',
] as const;
export type Ground = (typeof GROUNDS)[number];

export const STATEMENT_MAX_LENGTH = 1000;

/**
 * What the member is told (DSA art. 17 statement of reasons): the rule and the facts. Branded so
 * an unchecked value cannot reach a use case. Mirrors `public.require_notice` in the database.
 */
export type MemberNotice = { readonly ground: Ground; readonly statement: string } & { readonly __brand: 'MemberNotice' };

type NoticeError = Extract<ModerationErrorCode, 'invalid_ground' | 'statement_required' | 'statement_too_long'>;

export function parseMemberNotice(ground: string, statement: string): Result<MemberNotice, NoticeError> {
  if (!(GROUNDS as readonly string[]).includes(ground)) return fail('invalid_ground');
  const trimmed = statement.trim();
  if (trimmed.length === 0) return fail('statement_required');
  if (trimmed.length > STATEMENT_MAX_LENGTH) return fail('statement_too_long');
  return ok({ ground: ground as Ground, statement: trimmed } as MemberNotice);
}
