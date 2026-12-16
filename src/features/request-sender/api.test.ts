import { supabase } from '@/lib/supabase';

import { incomingRequestSenders, RequestSenderError, signedSenderPhotos } from './api';

const createSignedUrls = jest.fn();
jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn(), storage: { from: jest.fn() } } }));

const rpc = supabase.rpc as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  (supabase.storage.from as jest.Mock).mockReturnValue({ createSignedUrls });
});

it('reads the senders of incoming requests', async () => {
  const row = { request_id: 'r1', requester_id: 'u2', display_name: 'Marta' };
  rpc.mockResolvedValueOnce({ data: [row], error: null }).mockResolvedValueOnce({ data: null, error: null });
  await expect(incomingRequestSenders()).resolves.toEqual([row]);
  await expect(incomingRequestSenders()).resolves.toEqual([]);
  expect(rpc).toHaveBeenCalledWith('incoming_request_senders');
});

it('turns database errors into RequestSenderError', async () => {
  rpc.mockResolvedValue({ data: null, error: { message: 'permission denied' } });
  await expect(incomingRequestSenders()).rejects.toEqual(new RequestSenderError('permission denied'));
});

it('signs photo links keyed by path and leaves out the ones that failed', async () => {
  await expect(signedSenderPhotos([])).resolves.toEqual({});
  expect(createSignedUrls).not.toHaveBeenCalled();
  createSignedUrls.mockResolvedValueOnce({
    data: [
      { path: 'a/face.jpg', signedUrl: 'https://signed/a' },
      { path: 'b/face.jpg', signedUrl: null, error: 'not found' },
    ],
    error: null,
  });
  await expect(signedSenderPhotos(['a/face.jpg', 'b/face.jpg'])).resolves.toEqual({ 'a/face.jpg': 'https://signed/a' });
  expect(supabase.storage.from).toHaveBeenCalledWith('profile-photos');
  expect(createSignedUrls).toHaveBeenCalledWith(['a/face.jpg', 'b/face.jpg'], 300);
  createSignedUrls.mockResolvedValueOnce({ data: null, error: { message: 'denied' } });
  await expect(signedSenderPhotos(['a/face.jpg'])).rejects.toEqual(new RequestSenderError('denied'));
  createSignedUrls.mockResolvedValueOnce({ data: null, error: null });
  await expect(signedSenderPhotos(['a/face.jpg'])).resolves.toEqual({});
});
