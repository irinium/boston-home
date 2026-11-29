import { EMAIL_TIMEOUT_MS, RESEND_EMAILS_URL, resendSender } from './resend-http';

it('sends text, reply-to and headers with the key and a timeout', async () => {
  const fetchMock = jest.fn(async () => new Response('{}'));
  global.fetch = fetchMock as unknown as typeof fetch;
  const spy = jest.spyOn(AbortSignal, 'timeout');
  await resendSender({ apiKey: 'k', from: 'Account <a@x.io>', replyTo: 'help@x.io' })({
    to: 'b@y.io', subject: 's', text: 't', headers: { 'List-Unsubscribe': '<u>' },
  });
  expect(fetchMock).toHaveBeenCalledWith(RESEND_EMAILS_URL, expect.objectContaining({
    method: 'POST',
    headers: { Authorization: 'Bearer k', 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: 'Account <a@x.io>', to: ['b@y.io'], subject: 's', text: 't', reply_to: 'help@x.io', headers: { 'List-Unsubscribe': '<u>' } }),
  }));
  expect(spy).toHaveBeenCalledWith(EMAIL_TIMEOUT_MS);
  spy.mockRestore();
});

it('leaves out optional fields', async () => {
  const fetchMock = jest.fn(async () => new Response('{}'));
  global.fetch = fetchMock as unknown as typeof fetch;
  await resendSender({ apiKey: 'k', from: 'f', url: 'https://stub' })({ to: 'b@y.io', subject: 's', text: 't' });
  expect(JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)).toEqual({ from: 'f', to: ['b@y.io'], subject: 's', text: 't' });
});

it('posts to the stub URL when given, and to Resend when it is empty', async () => {
  const fetchMock = jest.fn(async () => new Response('{}'));
  global.fetch = fetchMock as unknown as typeof fetch;
  await resendSender({ apiKey: 'k', from: 'f', url: 'http://127.0.0.1:9000/emails' })({ to: 'b@y.io', subject: 's', text: 't' });
  await resendSender({ apiKey: 'k', from: 'f', url: '' })({ to: 'b@y.io', subject: 's', text: 't' });
  expect(fetchMock.mock.calls.map((c) => (c as unknown as [string])[0])).toEqual(['http://127.0.0.1:9000/emails', RESEND_EMAILS_URL]);
});

it('throws on a refusal and when not configured', async () => {
  global.fetch = jest.fn(async () => new Response('no', { status: 403 })) as unknown as typeof fetch;
  await expect(resendSender({ apiKey: 'k', from: 'f' })({ to: 'b@y.io', subject: 's', text: 't' })).rejects.toThrow('403');
  expect(() => resendSender({ apiKey: '', from: 'f' })).toThrow('EMAIL_FROM');
});
