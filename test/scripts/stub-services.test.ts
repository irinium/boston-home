import { answer, SERVICES } from '../../scripts/stub-services/routes';

const origin = 'http://127.0.0.1:54330';

describe('Daily', () => {
  it('creates rooms, finds any room, deletes rooms and issues meeting tokens', () => {
    expect(answer({ method: 'POST', path: `${SERVICES.daily}/rooms`, body: { name: 'm-1' } }, origin)).toEqual({
      status: 200,
      body: { name: 'm-1', url: `${origin}/daily-room/m-1` },
    });
    expect(answer({ method: 'POST', path: `${SERVICES.daily}/rooms`, body: null }, origin).body).toEqual({
      name: 'room',
      url: `${origin}/daily-room/room`,
    });
    expect(answer({ method: 'GET', path: `${SERVICES.daily}/rooms/m%201`, body: null }, origin).body).toEqual({
      name: 'm 1',
      url: `${origin}/daily-room/m%201`,
    });
    expect(answer({ method: 'DELETE', path: `${SERVICES.daily}/rooms/m-1`, body: null }, origin).status).toBe(200);
    expect(answer({ method: 'POST', path: `${SERVICES.daily}/meeting-tokens`, body: {} }, origin).body).toEqual({ token: 'stub-meeting-token' });
    expect(answer({ method: 'PUT', path: `${SERVICES.daily}/rooms`, body: {} }, origin).status).toBe(404);
  });
});

it('accepts every push with a ticket each', () => {
  expect(answer({ method: 'POST', path: SERVICES.expoPush, body: [{ to: 'a' }, { to: 'b' }] }, origin).body).toEqual({
    data: [
      { status: 'ok', id: 'stub-ticket-1' },
      { status: 'ok', id: 'stub-ticket-2' },
    ],
  });
  expect(answer({ method: 'POST', path: SERVICES.expoPush, body: { to: 'a' } }, origin).body).toEqual({
    data: [{ status: 'ok', id: 'stub-ticket-1' }],
  });
});

it('accepts every email, and knows nothing else', () => {
  expect(answer({ method: 'POST', path: SERVICES.resend, body: { to: ['a@b.co'] } }, origin)).toEqual({ status: 200, body: { id: 'stub-email' } });
  expect(answer({ method: 'GET', path: '/elsewhere', body: null }, origin).status).toBe(404);
});
