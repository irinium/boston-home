import { createHmac } from 'node:crypto';

import { dailySignature, handleDailyWebhook, MAX_SKEW_MS, type AttendancePorts } from './attendance';

const SECRET = Buffer.from('webhook-secret-bytes').toString('base64');
const NOW = new Date('2026-12-01T10:00:00Z');
const TS = String(NOW.getTime() / 1000);

const joined = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    version: '1.0.0',
    type: 'participant.joined',
    payload: { room: 'bh-1', user_id: 'user-1', joined_at: NOW.getTime() / 1000 - 60, ...over },
  });

/** The signature as Daily computes it, independently of the code under test. */
const sign = (body: string, ts = TS) =>
  createHmac('sha256', Buffer.from(SECRET, 'base64')).update(`${ts}.${body}`).digest('base64');

function ports(over: Partial<AttendancePorts> = {}) {
  const recordJoin = jest.fn(async () => ({ error: null }));
  return { recordJoin, secret: SECRET, now: () => NOW, log: jest.fn(), ...over } as AttendancePorts & {
    recordJoin: typeof recordJoin;
    log: jest.Mock;
  };
}

it('computes the same signature as Daily', async () => {
  expect(await dailySignature(SECRET, TS, 'abc')).toBe(sign('abc'));
  expect(await dailySignature('%%%', TS, 'abc')).toBeNull();
});

it('records a signed participant.joined event', async () => {
  const p = ports();
  const body = joined();
  const reply = await handleDailyWebhook(p, { signature: sign(body), timestamp: TS }, body);
  expect(reply).toEqual({ status: 200, body: { ok: true } });
  expect(p.recordJoin).toHaveBeenCalledWith('bh-1', 'user-1', new Date(NOW.getTime() - 60_000));
});

it('accepts a timestamp in milliseconds and falls back to now without joined_at', async () => {
  const p = ports();
  const body = joined({ joined_at: undefined });
  const ms = String(NOW.getTime());
  await handleDailyWebhook(p, { signature: sign(body, ms), timestamp: ms }, body);
  expect(p.recordJoin).toHaveBeenCalledWith('bh-1', 'user-1', NOW);
});

it('refuses unsigned, wrongly signed, stale and secretless calls', async () => {
  const body = joined();
  const p = ports();
  expect((await handleDailyWebhook(p, { signature: null, timestamp: TS }, body)).status).toBe(401);
  expect((await handleDailyWebhook(p, { signature: sign(body), timestamp: null }, body)).status).toBe(401);
  expect((await handleDailyWebhook(p, { signature: sign('other'), timestamp: TS }, body)).status).toBe(401);
  const old = String((NOW.getTime() - MAX_SKEW_MS - 1000) / 1000);
  expect((await handleDailyWebhook(p, { signature: sign(body, old), timestamp: old }, body)).status).toBe(401);
  expect((await handleDailyWebhook(p, { signature: sign(body, 'x'), timestamp: 'x' }, body)).status).toBe(401);
  const none = ports({ secret: undefined });
  expect((await handleDailyWebhook(none, { signature: sign(body), timestamp: TS }, body)).status).toBe(401);
  expect(p.recordJoin).not.toHaveBeenCalled();
});

it("answers Daily's unsigned verification call without doing anything", async () => {
  const p = ports();
  expect(await handleDailyWebhook(p, { signature: null, timestamp: null }, '{"test":"test"}')).toEqual({
    status: 200,
    body: { ok: true },
  });
  expect(p.recordJoin).not.toHaveBeenCalled();
});

it('ignores other events and incomplete payloads, and rejects bad JSON', async () => {
  const p = ports();
  for (const body of [
    JSON.stringify({ type: 'participant.left', payload: { room: 'bh-1', user_id: 'user-1' } }),
    joined({ user_id: undefined }),
    joined({ room: 7 }),
  ]) {
    expect(await handleDailyWebhook(p, { signature: sign(body), timestamp: TS }, body)).toEqual({
      status: 200,
      body: { ignored: true },
    });
  }
  expect((await handleDailyWebhook(p, { signature: null, timestamp: null }, 'nope')).status).toBe(400);
  expect(p.recordJoin).not.toHaveBeenCalled();
});

it('answers 500 on a database error so Daily retries', async () => {
  const p = ports({ recordJoin: jest.fn(async () => ({ error: { message: 'boom' } })) });
  const body = joined();
  expect(await handleDailyWebhook(p, { signature: sign(body), timestamp: TS }, body)).toEqual({
    status: 500,
    body: { error: 'failed' },
  });
  expect(p.log).toHaveBeenCalledWith('record_meeting_join failed', 'boom');
});
