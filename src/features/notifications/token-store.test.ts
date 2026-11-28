import { secureStorage } from '@/lib/secure-storage';

import { secureTokenStore } from './token-store';

jest.mock('@/lib/secure-storage', () => ({
  secureStorage: { getItem: jest.fn(async () => 'ExponentPushToken[a]'), setItem: jest.fn(), removeItem: jest.fn() },
}));

it('keeps the token in secure storage under one key', async () => {
  await expect(secureTokenStore.get()).resolves.toBe('ExponentPushToken[a]');
  await secureTokenStore.set('ExponentPushToken[b]');
  await secureTokenStore.clear();
  expect(secureStorage.getItem).toHaveBeenCalledWith('bh.push-token');
  expect(secureStorage.setItem).toHaveBeenCalledWith('bh.push-token', 'ExponentPushToken[b]');
  expect(secureStorage.removeItem).toHaveBeenCalledWith('bh.push-token');
});
