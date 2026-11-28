import { mapAvailable } from './availability';

it('has the map on iOS, on Android only with a Maps key, and never on the web', () => {
  expect(mapAvailable('ios', undefined)).toBe(true);
  expect(mapAvailable('android', { androidMapsEnabled: true })).toBe(true);
  expect(mapAvailable('android', { androidMapsEnabled: false })).toBe(false);
  expect(mapAvailable('android', undefined)).toBe(false);
  expect(mapAvailable('web', { androidMapsEnabled: true })).toBe(false);
});

it('reads the platform and build config by default', () => {
  expect(typeof mapAvailable()).toBe('boolean');
});
