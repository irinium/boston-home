import { handleUnsubscribe } from './unsubscribe';

const TOKEN = '0f8fad5b-d9cb-469f-a165-70867728950e';
const at = (t: string, method = 'GET') => new Request(`https://fn/email-unsubscribe?t=${t}`, { method });

it('asks first on GET and changes nothing (link scanners prefetch)', async () => {
  const unsubscribe = jest.fn(async () => {});
  const res = await handleUnsubscribe(at(TOKEN), unsubscribe);
  expect(res.status).toBe(200);
  expect(await res.text()).toContain('<form method="post">');
  expect(unsubscribe).not.toHaveBeenCalled();
  expect(res.headers.get('Content-Security-Policy')).toContain("default-src 'none'");
});

it('unsubscribes on POST (one-click)', async () => {
  const unsubscribe = jest.fn(async () => {});
  const res = await handleUnsubscribe(at(TOKEN.toUpperCase(), 'POST'), unsubscribe);
  expect(res.status).toBe(200);
  expect(unsubscribe).toHaveBeenCalledWith(TOKEN);
});

it('refuses a malformed token and other methods', async () => {
  const unsubscribe = jest.fn(async () => {});
  expect((await handleUnsubscribe(at('nope', 'POST'), unsubscribe)).status).toBe(400);
  expect((await handleUnsubscribe(at(TOKEN, 'PUT'), unsubscribe)).status).toBe(405);
  expect(unsubscribe).not.toHaveBeenCalled();
});
