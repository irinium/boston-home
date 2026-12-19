const load = (native: unknown) => {
  let mod: typeof import('./index') = undefined as never;
  jest.isolateModules(() => {
    jest.doMock('expo', () => ({ requireOptionalNativeModule: jest.fn(() => native) }));
    mod = require('./index');
  });
  return mod;
};

it('reports unsupported without the native module or on older iOS', async () => {
  for (const native of [null, { isSupported: false }]) {
    const mod = load(native);
    expect(mod.isTranslationSupported()).toBe(false);
    expect(mod.detectLanguage('Привіт')).toBeNull();
    expect(await mod.pairAvailability('uk', 'en')).toBe('unsupported');
    await expect(mod.translateTexts(['Привіт'], 'uk', 'en', false)).rejects.toThrow('translation_unsupported');
  }
});

it('passes calls to the native module', async () => {
  const native = {
    isSupported: true,
    detectLanguage: jest.fn(() => ({ language: 'pl', confidence: 0.97 })),
    availability: jest.fn(async () => 'installed'),
    translate: jest.fn(async () => ['Hello']),
  };
  const mod = load(native);
  expect(mod.isTranslationSupported()).toBe(true);
  expect(mod.detectLanguage('Cześć')).toEqual({ language: 'pl', confidence: 0.97 });
  expect(await mod.pairAvailability('pl', 'en')).toBe('installed');
  expect(await mod.translateTexts(['Cześć'], 'pl', 'en', true)).toEqual(['Hello']);
  expect(native.translate).toHaveBeenCalledWith(['Cześć'], 'pl', 'en', true);
});
