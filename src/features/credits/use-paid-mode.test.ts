import { act, renderHook } from '@testing-library/react-native';

const mockMaybeSingle = jest.fn();
jest.mock('@/lib/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ maybeSingle: mockMaybeSingle }) }) },
}));

const real = jest.requireActual<typeof import('./use-paid-mode')>('./use-paid-mode');

beforeEach(() => {
  real.resetPaidMode();
  mockMaybeSingle.mockReset();
});

it('reads the switch once and caches it', async () => {
  mockMaybeSingle.mockResolvedValue({ data: { paid_requests_enabled: true }, error: null });
  expect(await real.loadPaidMode()).toBe(true);
  expect(await real.loadPaidMode()).toBe(true);
  expect(mockMaybeSingle).toHaveBeenCalledTimes(1);
});

it('treats an error or a failed call as free and tries again next time', async () => {
  mockMaybeSingle.mockResolvedValueOnce({ data: null, error: { message: 'x' } });
  expect(await real.loadPaidMode()).toBe(false);
  mockMaybeSingle.mockRejectedValueOnce(new Error('offline'));
  expect(await real.loadPaidMode()).toBe(false);
  mockMaybeSingle.mockResolvedValueOnce({ data: { paid_requests_enabled: false }, error: null });
  expect(await real.loadPaidMode()).toBe(false);
  expect(mockMaybeSingle).toHaveBeenCalledTimes(3);
});

it('gives screens the switch once it is read', async () => {
  mockMaybeSingle.mockResolvedValue({ data: { paid_requests_enabled: true }, error: null });
  const { result, unmount } = await renderHook(() => real.usePaidMode());
  await act(async () => {});
  expect(result.current).toBe(true);
  await unmount();
});
