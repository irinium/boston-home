import { JOIN_ERROR_CODES } from '@/lib/meeting-time';

import { JOIN_ERRORS } from './daily';
import { hasBearer, safeEqual } from './secret';

it('compares secrets exactly', () => {
  expect(safeEqual('abc', 'abc')).toBe(true);
  expect(safeEqual('abc', 'abd')).toBe(false);
  expect(safeEqual('abc', 'abcd')).toBe(false);
  expect(safeEqual('', '')).toBe(true);
});

it('accepts only the configured bearer secret', () => {
  expect(hasBearer('Bearer s3cret', 's3cret')).toBe(true);
  expect(hasBearer('Bearer wrong', 's3cret')).toBe(false);
  expect(hasBearer(null, 's3cret')).toBe(false);
  expect(hasBearer('Bearer ', undefined)).toBe(false);
  expect(hasBearer('Bearer ', '')).toBe(false);
});

it('the app explains every error code the join function can return', () => {
  expect(JOIN_ERROR_CODES).toEqual(expect.arrayContaining([...JOIN_ERRORS, 'video_unavailable']));
});
