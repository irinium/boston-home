import { supabase } from '@/lib/supabase';

import { ConsentError, giveListingConsent, myListingConsent, withdrawListingConsent } from './api';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));

const rpc = supabase.rpc as jest.Mock;

it('reads her consent status', async () => {
  const doc = { current_version: 1, given: true, given_at: 'x', policy_version: 1 };
  rpc.mockResolvedValue({ data: doc, error: null });
  await expect(myListingConsent()).resolves.toEqual(doc);
  expect(rpc).toHaveBeenCalledWith('my_listing_consent');
  rpc.mockResolvedValue({ data: null, error: { message: 'boom' } });
  await expect(myListingConsent()).rejects.toThrow(ConsentError);
});

it('records the consent with the shown policy version', async () => {
  rpc.mockResolvedValue({ error: null });
  await giveListingConsent(1);
  expect(rpc).toHaveBeenCalledWith('give_listing_consent', { p_version: 1 });
  rpc.mockResolvedValue({ error: { message: 'policy_outdated' } });
  await expect(giveListingConsent(1)).rejects.toThrow('policy_outdated');
});

it('withdraws the consent', async () => {
  rpc.mockResolvedValue({ data: true, error: null });
  await expect(withdrawListingConsent()).resolves.toBe(true);
  expect(rpc).toHaveBeenCalledWith('withdraw_listing_consent');
  rpc.mockResolvedValue({ data: false, error: null });
  await expect(withdrawListingConsent()).resolves.toBe(false);
  rpc.mockResolvedValue({ data: null, error: { message: 'not_authenticated' } });
  await expect(withdrawListingConsent()).rejects.toThrow(ConsentError);
});
