import { hasText, joinState, minutes, MeetingRulesError, parseMeetingRules, type MeetingRules } from './rules';

const RAW = {
  join_opens_before_minutes: 10,
  join_closes_after_minutes: 720,
  reserved_minutes: 60,
  booking_notice_minutes: 30,
  booking_step_minutes: 30,
  join_errors: ['meeting_not_found', 'too_early'],
  booking_errors: ['too_soon'],
};

describe('parseMeetingRules', () => {
  it('turns the minutes from the database into milliseconds', () => {
    expect(parseMeetingRules(RAW)).toEqual({
      joinOpensBeforeMs: 600_000,
      joinClosesAfterMs: 43_200_000,
      reservedMs: 3_600_000,
      bookingNoticeMs: 1_800_000,
      bookingStepMs: 1_800_000,
      joinErrors: ['meeting_not_found', 'too_early'],
      bookingErrors: ['too_soon'],
    });
  });

  it.each([
    ['nothing', null],
    ['a string', 'rules'],
    ['a missing window', { ...RAW, reserved_minutes: undefined }],
    ['a negative window', { ...RAW, booking_notice_minutes: -1 }],
    ['a window as text', { ...RAW, join_opens_before_minutes: '10' }],
    ['codes that are not a list', { ...RAW, join_errors: 'too_early' }],
    ['codes that are not text', { ...RAW, booking_errors: [1] }],
  ])('refuses %s', (_, raw) => {
    expect(() => parseMeetingRules(raw)).toThrow(MeetingRulesError);
  });
});

describe('joinState', () => {
  const rules = parseMeetingRules(RAW);
  const start = '2026-12-01T10:00:00Z';
  const at = (iso: string) => Date.parse(iso);

  it('opens and closes the room by the rules', () => {
    expect(joinState(rules, start, at('2026-12-01T09:49:00Z'))).toBe('waiting');
    expect(joinState(rules, start, at('2026-12-01T09:50:00Z'))).toBe('open');
    expect(joinState(rules, start, at('2026-12-01T22:00:00Z'))).toBe('open');
    expect(joinState(rules, start, at('2026-12-01T22:00:01Z'))).toBe('over');
  });

  it('follows other values from the database without code changes', () => {
    const wider: MeetingRules = { ...rules, joinOpensBeforeMs: 30 * 60_000, joinClosesAfterMs: 60 * 60_000 };
    expect(joinState(wider, start, at('2026-12-01T09:30:00Z'))).toBe('open');
    expect(joinState(wider, start, at('2026-12-01T11:00:01Z'))).toBe('over');
  });
});

it('rounds a duration to minutes', () => {
  expect(minutes(600_000)).toBe(10);
  expect(minutes(89_000)).toBe(1);
});

it('knows which codes have a text', () => {
  const texts = { too_soon: 'x' };
  expect(hasText(texts, 'too_soon')).toBe(true);
  expect(hasText(texts, 'toString')).toBe(false);
  expect(hasText(texts, 'other')).toBe(false);
  expect(hasText(texts, null)).toBe(false);
});
