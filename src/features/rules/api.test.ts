import { supabase } from '@/lib/supabase';

import { acceptCommunityRules, myRulesStatus, RulesError } from './api';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));

const rpc = supabase.rpc as jest.Mock;

it('reads her rules status', async () => {
  rpc.mockResolvedValue({ data: { current_version: 1, accepted: true, accepted_at: 'x' }, error: null });
  await expect(myRulesStatus()).resolves.toEqual({ current_version: 1, accepted: true, accepted_at: 'x' });
  expect(rpc).toHaveBeenCalledWith('my_rules_status');
  rpc.mockResolvedValue({ data: null, error: { message: 'boom' } });
  await expect(myRulesStatus()).rejects.toThrow(RulesError);
});

it('records the acceptance with the shown version', async () => {
  rpc.mockResolvedValue({ error: null });
  await acceptCommunityRules(1, true);
  expect(rpc).toHaveBeenCalledWith('accept_community_rules', { p_version: 1, p_adult: true });
  rpc.mockResolvedValue({ error: { message: 'rules_outdated' } });
  await expect(acceptCommunityRules(1, true)).rejects.toThrow('rules_outdated');
});
