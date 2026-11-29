import { mapAvailable } from './availability';

it('has the map on iOS and Android only with that platform\'s Google Maps key, never on the web', () => {
  expect(mapAvailable('ios', { iosMapsEnabled: true })).toBe(true);
  expect(mapAvailable('ios', { androidMapsEnabled: true })).toBe(false);
  expect(mapAvailable('ios', undefined)).toBe(false);
  expect(mapAvailable('android', { androidMapsEnabled: true })).toBe(true);
  expect(mapAvailable('android', { androidMapsEnabled: false, iosMapsEnabled: true })).toBe(false);
  expect(mapAvailable('android', undefined)).toBe(false);
  expect(mapAvailable('web', { iosMapsEnabled: true, androidMapsEnabled: true })).toBe(false);
});

it('reads the platform and build config by default', () => {
  expect(typeof mapAvailable()).toBe('boolean');
});
