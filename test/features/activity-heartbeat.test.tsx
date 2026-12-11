import { act, renderHook } from '@testing-library/react-native';
import { Alert, AppState } from 'react-native';
import { mockPaidMode } from '../paid-mode-mock';

import { touchActivity } from '@/features/retention/api';
import { useActivityHeartbeat } from '@/features/retention/use-activity-heartbeat';

jest.mock('@/features/retention/api', () => ({ touchActivity: jest.fn() }));

const touch = touchActivity as jest.Mock;
let onChange: ((state: string) => void) | null = null;
const remove = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  touch.mockResolvedValue(null);
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
    onChange = handler as (state: string) => void;
    return { remove } as never;
  });
});

it('does nothing while signed out', async () => {
  await renderHook(() => useActivityHeartbeat(null));
  expect(touch).not.toHaveBeenCalled();
});

it('reports activity on sign-in and on foreground at most hourly', async () => {
  const now = jest.spyOn(Date, 'now').mockReturnValue(0);
  const view = await renderHook(() => useActivityHeartbeat('u1'));
  expect(touch).toHaveBeenCalledTimes(1);
  await act(async () => onChange!('active'));
  expect(touch).toHaveBeenCalledTimes(1);
  now.mockReturnValue(60 * 60 * 1000);
  await act(async () => onChange!('background'));
  await act(async () => onChange!('active'));
  expect(touch).toHaveBeenCalledTimes(2);
  await view.unmount();
  expect(remove).toHaveBeenCalled();
  now.mockRestore();
});

it('tells her the account is kept when a deletion was pending', async () => {
  touch.mockResolvedValue('2026-12-28T00:00:00Z');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await renderHook(() => useActivityHeartbeat('u1'));
  await act(async () => {});
  expect(alert).toHaveBeenCalledWith('Welcome back', expect.stringMatching(/due to be deleted on .+ it is kept/));
});

it('does not mention credits in the welcome back note while the app is free', async () => {
  mockPaidMode.paid = false;
  touch.mockResolvedValue('2026-12-28T00:00:00Z');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await renderHook(() => useActivityHeartbeat('u1'));
  await act(async () => {});
  expect(alert).toHaveBeenCalledWith('Welcome back', expect.not.stringMatching(/credit/));
});

it('logs a failed report without bothering her', async () => {
  touch.mockRejectedValue(new Error('offline'));
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderHook(() => useActivityHeartbeat('u1'));
  await act(async () => {});
  expect(warn).toHaveBeenCalledWith('touch_activity failed', 'Error: offline');
});
