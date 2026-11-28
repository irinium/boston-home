const load = (native: unknown) => {
  let mod: typeof import('./index') = undefined as never;
  jest.isolateModules(() => {
    jest.doMock('expo', () => ({ requireOptionalNativeModule: jest.fn(() => native) }));
    mod = require('./index');
  });
  return mod;
};

it('returns null without the native module or on unsupported devices', async () => {
  expect(await load(null).deviceCheckToken()).toBeNull();
  expect(await load({ isSupported: false, generateTokenAsync: jest.fn() }).deviceCheckToken()).toBeNull();
});

it('returns the DCDevice token', async () => {
  expect(await load({ isSupported: true, generateTokenAsync: async () => 'dGVzdA==' }).deviceCheckToken()).toBe('dGVzdA==');
});
