import { act, renderHook } from '@testing-library/react-native';

import { myRulesStatus } from '@/features/rules/api';
import { useRulesPrompt } from '@/features/rules/use-rules-prompt';

import { mockRouter } from '../expo-router-mock';

jest.mock('@/features/rules/api', () => ({ myRulesStatus: jest.fn() }));

const status = myRulesStatus as jest.Mock;
const flush = () => act(async () => {});

beforeEach(() => {
  jest.clearAllMocks();
  status.mockResolvedValue({ current_version: 1, accepted: false, accepted_at: null });
});

it('opens the rules at entry once per sign-in when she has not accepted them', async () => {
  const { rerender } = await renderHook(({ signedIn }: { signedIn: boolean }) => useRulesPrompt(signedIn), {
    initialProps: { signedIn: true },
  });
  await flush();
  expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/rules', params: { need: 'accept' } });
  await rerender({ signedIn: true });
  await flush();
  expect(status).toHaveBeenCalledTimes(1);
  await rerender({ signedIn: false });
  await rerender({ signedIn: true });
  await flush();
  expect(status).toHaveBeenCalledTimes(2);
});

it('stays quiet for guests, when she accepted, and when the status cannot be read', async () => {
  await renderHook(() => useRulesPrompt(false));
  expect(status).not.toHaveBeenCalled();
  status.mockResolvedValue({ current_version: 1, accepted: true, accepted_at: 'x' });
  await renderHook(() => useRulesPrompt(true));
  await flush();
  status.mockRejectedValue(new Error('offline'));
  await renderHook(() => useRulesPrompt(true));
  await flush();
  expect(mockRouter.push).not.toHaveBeenCalled();
});

it('asks for an app update when the server has newer rules', async () => {
  status.mockResolvedValue({ current_version: 9, accepted: false, accepted_at: null });
  await renderHook(() => useRulesPrompt(true));
  await flush();
  expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/rules', params: { need: 'update_app' } });
});
