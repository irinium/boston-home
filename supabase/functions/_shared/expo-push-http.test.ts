import { EXPO_PUSH_URL, expoPushApi, PUSH_TIMEOUT_MS } from './expo-push-http';
import type { PushMessage } from './notify';

const MESSAGE: PushMessage = {
  to: 'ExponentPushToken[a]',
  title: 'Boston Home',
  body: 'You have a new request.',
  sound: 'default',
  priority: 'high',
  channelId: 'default',
  data: { url: '/inbox' },
};

const respond = (status: number, body: unknown) => {
  const fetchMock = jest.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(body), { status }));
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
};

it('posts the messages as JSON with the access token and returns the tickets', async () => {
  const fetchMock = respond(200, { data: [{ status: 'ok', id: 'r1' }] });
  await expect(expoPushApi({ accessToken: 'secret' })([MESSAGE])).resolves.toEqual([{ status: 'ok', id: 'r1' }]);
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe(EXPO_PUSH_URL);
  expect(init).toMatchObject({
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: 'Bearer secret' },
    body: JSON.stringify([MESSAGE]),
  });
  expect(init.signal).toBeInstanceOf(AbortSignal);
});

it('refuses to work without an access token', () => {
  expect(() => expoPushApi({ accessToken: '' })).toThrow('EXPO_ACCESS_TOKEN is required');
});

it('can be pointed at a local stub', async () => {
  const fetchMock = respond(200, { data: [] });
  await expoPushApi({ accessToken: 't', url: 'http://localhost:9999/push' })([]);
  expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:9999/push');
});

it('gives up on a request that hangs', async () => {
  const timeout = jest.spyOn(AbortSignal, 'timeout');
  respond(200, { data: [] });
  await expoPushApi({ accessToken: 't' })([]);
  await expoPushApi({ accessToken: 't', timeoutMs: 5 })([]);
  expect(timeout.mock.calls).toEqual([[PUSH_TIMEOUT_MS], [5]]);
  expect(PUSH_TIMEOUT_MS).toBeLessThan(10 * 60 * 1000);
});

it('rejects on an HTTP error or an answer without tickets', async () => {
  respond(503, {});
  await expect(expoPushApi({ accessToken: 't' })([MESSAGE])).rejects.toThrow('expo push http 503');
  respond(200, { errors: [{ code: 'PUSH_TOO_MANY_EXPERIENCE_IDS' }] });
  await expect(expoPushApi({ accessToken: 't' })([MESSAGE])).rejects.toThrow('expo push: no tickets');
});
