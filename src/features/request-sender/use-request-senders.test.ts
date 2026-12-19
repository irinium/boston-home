import { act, renderHook } from '@testing-library/react-native';

import type { RequestSender } from './api';
import { useRequestSenders } from './use-request-senders';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const marta = { request_id: 'r1', requester_id: 'u2', display_name: 'Marta', photo_path: 'u2/face.jpg' } as RequestSender;
const ola = { request_id: 'r2', requester_id: 'u3', display_name: 'Ola', photo_path: null } as RequestSender;

it('loads the senders and their photo links', async () => {
  const deps = { load: jest.fn(async () => [marta, ola]), sign: jest.fn(async () => ({ 'u2/face.jpg': 'https://signed' })) };
  const { result } = await renderHook(() => useRequestSenders(deps));
  await act(() => result.current.reload());
  expect(deps.sign).toHaveBeenCalledWith(['u2/face.jpg']);
  expect(result.current.senders).toEqual({ r1: marta, r2: ola });
  expect(result.current.photos).toEqual({ 'u2/face.jpg': 'https://signed' });
});

it('keeps the cards without photos when signing fails', async () => {
  const deps = { load: jest.fn(async () => [marta]), sign: jest.fn(async () => Promise.reject(new Error('denied'))) };
  const { result } = await renderHook(() => useRequestSenders(deps));
  await act(() => result.current.reload());
  expect(result.current.senders).toEqual({ r1: marta });
  expect(result.current.photos).toEqual({});
});

it('shows no cards when the senders cannot be read', async () => {
  const deps = { load: jest.fn(async () => Promise.reject(new Error('offline'))), sign: jest.fn() };
  const { result } = await renderHook(() => useRequestSenders(deps));
  await act(() => result.current.reload());
  expect(result.current.senders).toEqual({});
  expect(deps.sign).not.toHaveBeenCalled();
});
