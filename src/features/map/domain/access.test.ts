import { mapAccess } from './access';

it('shows points only to trusted members on a build that has the map', () => {
  expect(mapAccess(false, true, { trusted: true })).toBe('unavailable');
  expect(mapAccess(true, false, null)).toBe('signed_out');
  expect(mapAccess(true, true, { trusted: false })).toBe('not_trusted');
  expect(mapAccess(true, true, { trusted: true })).toBe('allowed');
});

it('waits for the account instead of guessing that she is not trusted (B8)', () => {
  expect(mapAccess(true, true, null)).toBe('account_loading');
});
