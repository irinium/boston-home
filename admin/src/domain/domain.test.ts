import { describe, expect, it } from 'vitest';

import { makeAccount } from '../../test/fakes';
import { addDays, percent, summarize, toDay } from './analytics';
import { availableAccountActions, isAutomaticSuspension } from './account';
import { parseEmail, parseOtp } from './email';
import { errorCodeFromMessage } from './errors';
import { similarity } from './photo';
import { isPossibleEvasion } from './accountLink';
import { makeLink } from '../../test/fakes';
import { parseNote, parseReason } from './reason';
import { parseTotp } from './email';
import { availableDecisions, isClosed, mergePage } from './report';

describe('parseReason', () => {
  it('trims and accepts a reason of 3 to 500 characters', () => {
    expect(parseReason('  fake photos ')).toEqual({ ok: true, value: 'fake photos' });
    expect(parseReason('abc').ok).toBe(true);
    expect(parseReason('x'.repeat(500)).ok).toBe(true);
  });

  it('rejects blank, short and long reasons', () => {
    expect(parseReason('   ')).toEqual({ ok: false, error: 'reason_required' });
    expect(parseReason(' ab ')).toEqual({ ok: false, error: 'reason_required' });
    expect(parseReason('x'.repeat(501))).toEqual({ ok: false, error: 'reason_too_long' });
  });

  it('allows an empty note but keeps the length limit', () => {
    expect(parseNote('  ')).toEqual({ ok: true, value: '' });
    expect(parseNote('x'.repeat(501))).toEqual({ ok: false, error: 'reason_too_long' });
  });
});

describe('parseEmail and parseOtp', () => {
  it('normalises a valid email', () => {
    expect(parseEmail('  Admin@Example.ORG ')).toEqual({ ok: true, value: 'admin@example.org' });
  });

  it.each(['', 'admin', 'admin@', 'a b@c.d', `${'a'.repeat(250)}@b.cd`])('rejects %j', (input) => {
    expect(parseEmail(input)).toEqual({ ok: false, error: 'invalid_email' });
  });

  it('accepts exactly six digits from an authenticator', () => {
    expect(parseTotp('654 321')).toEqual({ ok: true, value: '654321' });
    expect(parseTotp('12345').ok).toBe(false);
    expect(parseTotp('1234567').ok).toBe(false);
  });

  it('accepts 6 to 10 digits, ignoring spaces', () => {
    expect(parseOtp('123 456')).toEqual({ ok: true, value: '123456' });
    expect(parseOtp('12345').ok).toBe(false);
    expect(parseOtp('12345a').ok).toBe(false);
  });
});

describe('errorCodeFromMessage', () => {
  it('finds a known code inside a database message', () => {
    expect(errorCodeFromMessage('ERROR: not_admin')).toBe('not_admin');
    expect(errorCodeFromMessage('already_suspended')).toBe('already_suspended');
  });

  it('does not match a code that is only part of a word', () => {
    expect(errorCodeFromMessage('xnot_adminx')).toBe('unexpected');
  });

  it('never surfaces unknown or client-only codes from the server', () => {
    expect(errorCodeFromMessage('duplicate key value')).toBe('unexpected');
    expect(errorCodeFromMessage('invalid_email')).toBe('unexpected');
    expect(errorCodeFromMessage(null)).toBe('unexpected');
    expect(errorCodeFromMessage('')).toBe('unexpected');
  });
});

describe('reports', () => {
  it('knows closed statuses', () => {
    expect(isClosed('resolved')).toBe(true);
    expect(isClosed('dismissed')).toBe(true);
    expect(isClosed('open')).toBe(false);
    expect(isClosed('reviewing')).toBe(false);
  });

  it('offers decisions that move a report forward and never back to open', () => {
    expect(availableDecisions('open')).toEqual(['reviewing', 'resolved', 'dismissed']);
    expect(availableDecisions('reviewing')).toEqual(['resolved', 'dismissed']);
    expect(availableDecisions('resolved')).toEqual(['dismissed']);
    expect(availableDecisions('dismissed')).toEqual(['resolved']);
  });

  it('merges pages without duplicates', () => {
    expect(mergePage([{ id: 1 }, { id: 2 }], [{ id: 2 }, { id: 3 }])).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }]);
  });
});

describe('account actions', () => {
  it('offers suspend and hide for an active member', () => {
    expect(availableAccountActions(makeAccount())).toEqual({
      suspend: true, unsuspend: false, hideListing: true, unhideListing: false,
    });
  });

  it('offers unsuspend and unhide when both are in force', () => {
    const account = makeAccount({ isSuspended: true, listing: { id: 'l', status: 'hidden', title: 'T' } });
    expect(availableAccountActions(account)).toEqual({
      suspend: false, unsuspend: true, hideListing: false, unhideListing: true,
    });
  });

  it('lets one moderator suspend another, and has no listing actions without a listing', () => {
    expect(availableAccountActions(makeAccount({ isAdmin: true, listing: null }))).toEqual({
      suspend: true, unsuspend: false, hideListing: false, unhideListing: false,
    });
  });

  it('offers nothing on her own account', () => {
    expect(availableAccountActions(makeAccount({ isSelf: true, isSuspended: true, listing: { id: 'l', status: 'hidden', title: 'T' } }))).toEqual({
      suspend: false, unsuspend: false, hideListing: false, unhideListing: false,
    });
  });

  it('recognises automatic suspensions', () => {
    expect(isAutomaticSuspension('auto: report 123')).toBe(true);
    expect(isAutomaticSuspension('fake photos')).toBe(false);
    expect(isAutomaticSuspension(null)).toBe(false);
  });
});

describe('photo similarity', () => {
  it('names the closeness of a duplicate', () => {
    expect(similarity(0)).toBe('identical');
    expect(similarity(3)).toBe('near');
    expect(similarity(6)).toBe('similar');
  });
});

describe('account links', () => {
  it('marks a link between a suspended and an active account', () => {
    const active = { id: 'a', displayName: null, isSuspended: false, createdAt: new Date() };
    expect(isPossibleEvasion(makeLink({ accounts: [active, { ...active, id: 'b' }] }))).toBe(false);
    expect(isPossibleEvasion(makeLink({ accounts: [{ ...active, isSuspended: true }, { ...active, id: 'b' }] }))).toBe(true);
    expect(isPossibleEvasion(makeLink({ accounts: [{ ...active, isSuspended: true }, { ...active, id: 'b', isSuspended: true }] }))).toBe(false);
  });
});

describe('analytics', () => {
  it('counts days in UTC', () => {
    expect(toDay(new Date('2026-11-29T23:30:00-02:00'))).toBe('2026-11-30');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('sums the range and fills every day, newest first', () => {
    const summary = summarize([
      { day: '2026-11-03', metric: 'sign_up', count: 2 },
      { day: '2026-11-01', metric: 'sign_up', count: 1 },
      { day: '2026-11-01', metric: 'meeting_met', count: 1 },
      { day: '2026-10-31', metric: 'sign_up', count: 9 },
    ], '2026-11-01', '2026-11-03');
    expect(summary.totals).toMatchObject({ sign_up: 3, meeting_met: 1, request_sent: 0 });
    expect(summary.days.map((d) => d.day)).toEqual(['2026-11-03', '2026-11-02', '2026-11-01']);
    expect(summary.days[1]!.counts.sign_up).toBe(0);
  });

  it('gives a percent only when there is something to divide by', () => {
    expect(percent(1, 3)).toBe(33);
    expect(percent(0, 0)).toBeNull();
  });
});
