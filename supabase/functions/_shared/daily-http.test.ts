import { dailyApi, json } from './daily-http';

it('calls the Daily API with the key and a JSON body', async () => {
  const fetchMock = jest.fn(async () => new Response('{}'));
  global.fetch = fetchMock as unknown as typeof fetch;
  const daily = dailyApi('key-1');
  await daily('/rooms', { method: 'POST', body: { name: 'x' } });
  await daily('/rooms/x');
  expect(fetchMock).toHaveBeenNthCalledWith(1, 'https://api.daily.co/v1/rooms', {
    method: 'POST',
    body: '{"name":"x"}',
    headers: { Authorization: 'Bearer key-1', 'Content-Type': 'application/json' },
  });
  expect(fetchMock).toHaveBeenNthCalledWith(2, 'https://api.daily.co/v1/rooms/x', expect.objectContaining({ method: 'GET', body: undefined }));
});

it('calls a stub instead when a base URL is given', async () => {
  const fetchMock = jest.fn(async () => new Response('{}'));
  global.fetch = fetchMock as unknown as typeof fetch;
  await dailyApi('key-1', 'http://127.0.0.1:9000/daily/')('/rooms/x');
  await dailyApi('key-1', '')('/rooms/x');
  expect(fetchMock).toHaveBeenNthCalledWith(1, 'http://127.0.0.1:9000/daily/rooms/x', expect.anything());
  expect(fetchMock).toHaveBeenNthCalledWith(2, 'https://api.daily.co/v1/rooms/x', expect.anything());
});

it('builds JSON responses', async () => {
  const r = json({ a: 1 }, 418);
  expect(r.status).toBe(418);
  expect(await r.json()).toEqual({ a: 1 });
});
