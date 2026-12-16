import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as WebBrowser from 'expo-web-browser';
import { Alert } from 'react-native';
import { mockPaidMode } from '../paid-mode-mock';

import { myRulesStatus } from '@/features/rules/api';
import { ApiError, cancelMeeting, displayNames, joinMeeting, myMeetings, myRequests, respondToRequest } from '@/lib/api';
import type { ConnectionRequest } from '@/lib/types';
import { hasMetBefore } from '@/features/safety/api';
import { loadMeetingRules } from '@/features/meeting-rules/api';
import { incomingRequestSenders, signedSenderPhotos } from '@/features/request-sender/api';

import { MEETING_RULES } from '../fixtures';

import { ME, signIn } from '../auth-mock';
import { mockRouter } from '../expo-router-mock';
import InboxScreen from '@/app/inbox';

jest.mock('@/providers/auth', () => require('../auth-mock'));
jest.mock('@/lib/api', () => {
  const actual = jest.requireActual('@/lib/api');
  const mocked = jest.createMockFromModule<typeof actual>('@/lib/api');
  return { ...mocked, ApiError: actual.ApiError };
});
jest.mock('@/features/rules/api', () => ({ myRulesStatus: jest.fn() }));
jest.mock('@/features/meeting-rules/api', () => ({
  loadMeetingRules: jest.fn(async () => require('../fixtures').MEETING_RULES),
  clearMeetingRules: jest.fn(),
}));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));
jest.mock('@/features/safety/api', () => ({ hasMetBefore: jest.fn() }));
jest.mock('@/features/request-sender/api', () => ({
  incomingRequestSenders: jest.fn(async () => []),
  signedSenderPhotos: jest.fn(async () => ({})),
}));

const req = (over: Partial<ConnectionRequest>): ConnectionRequest => ({
  id: 'r1',
  listing_id: 'l1',
  owner_id: ME,
  requester_id: 'other',
  message: 'Hi there',
  status: 'pending',
  created_at: '2026-11-20T10:00:00Z',
  ...over,
});

beforeEach(() => {
  jest.clearAllMocks();
  signIn();
  (myRequests as jest.Mock).mockResolvedValue([
    req({}),
    req({ id: 'r2', owner_id: 'owner-2', requester_id: ME, message: '', status: 'accepted' }),
  ]);
  (myMeetings as jest.Mock).mockResolvedValue([]);
  // Most tests are about a pair that met before; the first-meeting checklist has its own test.
  (hasMetBefore as jest.Mock).mockResolvedValue(true);
  (displayNames as jest.Mock).mockResolvedValue({ 'owner-2': 'Olena' });
  (myRulesStatus as jest.Mock).mockResolvedValue({ current_version: 1, accepted: true, accepted_at: '2026-11-01T00:00:00Z' });
});

/** Presses the confirming button of the last Alert. */
const confirmAlert = async (alert: jest.SpyInstance) => {
  const buttons = alert.mock.calls.at(-1)![2];
  await act(async () => buttons[1].onPress());
};

it('shows who sent an incoming request', async () => {
  (incomingRequestSenders as jest.Mock).mockResolvedValue([
    { request_id: 'r1', requester_id: 'other', display_name: 'Marta', age_band: '35_44', languages: ['uk'],
      photo_path: 'other/face.jpg', country_code: 'PL', city: 'Kraków' },
  ]);
  (signedSenderPhotos as jest.Mock).mockResolvedValue({ 'other/face.jpg': 'https://signed/face' });
  await render(<InboxScreen />);
  expect(await screen.findByText('Marta')).toBeOnTheScreen();
  expect(screen.getByText('35–44 · Kraków, Poland')).toBeOnTheScreen();
  expect(screen.getByLabelText('Photo of Marta')).toBeOnTheScreen();
  expect(signedSenderPhotos).toHaveBeenCalledWith(['other/face.jpg']);
  // A sent request shows no sender card.
  await fireEvent.press(screen.getByText('Sent'));
  expect(screen.queryByText('Marta')).toBeNull();
});

it('lists incoming requests and lets the owner accept', async () => {
  await render(<InboxScreen />);
  expect(await screen.findByText('Hi there')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Accept'));
  expect(respondToRequest).toHaveBeenCalledWith('r1', true);
  await waitFor(() => expect(myRequests).toHaveBeenCalledTimes(2));
});

it('asks for the community rules before accepting when they are not accepted', async () => {
  (myRulesStatus as jest.Mock).mockResolvedValue({ current_version: 1, accepted: false, accepted_at: null });
  await render(<InboxScreen />);
  await fireEvent.press(await screen.findByText('Accept'));
  expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/rules', params: { need: 'accept' } });
  expect(respondToRequest).not.toHaveBeenCalled();
});

it('lets the owner decline and report the requester', async () => {
  await render(<InboxScreen />);
  await screen.findByText('Hi there');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await fireEvent.press(screen.getByText('Decline'));
  expect(respondToRequest).not.toHaveBeenCalled();
  await confirmAlert(alert);
  expect(respondToRequest).toHaveBeenCalledWith('r1', false);
  await fireEvent.press(screen.getByText('Report'));
  expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/report', params: { reportedId: 'other', requestId: 'r1' } });
});

it('shows sent requests without answer buttons', async () => {
  await render(<InboxScreen />);
  await screen.findByText('Hi there');
  await fireEvent.press(screen.getByText('Sent'));
  expect(screen.getByText(/Accepted/)).toBeOnTheScreen();
  expect(screen.queryByText('Accept')).toBeNull();
  await fireEvent.press(screen.getByText('Choose a meeting time'));
  expect(mockRouter.push).toHaveBeenCalledWith({
    pathname: '/book/[requestId]',
    params: { requestId: 'r2' },
  });
  await fireEvent.press(screen.getByText('Report'));
  expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/report', params: { reportedId: 'owner-2', requestId: 'r2' } });
  await fireEvent.press(screen.getByText('Incoming'));
  expect(screen.getByText('Hi there')).toBeOnTheScreen();
});

it('owners of accepted requests are pointed to their free time', async () => {
  (myRequests as jest.Mock).mockResolvedValue([req({ status: 'accepted' })]);
  await render(<InboxScreen />);
  await fireEvent.press(await screen.findByText('My free time'));
  expect(mockRouter.push).toHaveBeenCalledWith('/availability');
});

it('lists upcoming meetings, hides booking for them and cancels', async () => {
  (myMeetings as jest.Mock).mockResolvedValue([
    { id: 'm1', request_id: 'r2', owner_id: 'owner-2', requester_id: ME, starts_at: new Date(Date.now() + 86_400_000).toISOString(), ends_at: new Date(Date.now() + 88_200_000).toISOString(), status: 'scheduled' },
  ]);
  await render(<InboxScreen />);
  expect(await screen.findByText('Upcoming meetings')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Sent'));
  expect(screen.queryByText('Choose a meeting time')).toBeNull();
  expect(screen.getByText(/^Olena · /)).toBeOnTheScreen();
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await fireEvent.press(screen.getByText('Cancel meeting'));
  expect(cancelMeeting).not.toHaveBeenCalled();
  await confirmAlert(alert);
  expect(cancelMeeting).toHaveBeenCalledWith('m1');
  await fireEvent.press(screen.getAllByText('Report')[0]);
  expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/report', params: { reportedId: 'owner-2', requestId: 'r2', meetingId: 'm1' } });
});

it('does not promise a credit back when cancelling while the app is free', async () => {
  mockPaidMode.paid = false;
  (myMeetings as jest.Mock).mockResolvedValue([
    { id: 'm1', request_id: 'r2', owner_id: 'owner-2', requester_id: ME, starts_at: new Date(Date.now() + 86_400_000).toISOString(), ends_at: new Date(Date.now() + 88_200_000).toISOString(), status: 'scheduled' },
  ]);
  await render(<InboxScreen />);
  await screen.findByText('Upcoming meetings');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await fireEvent.press(screen.getByText('Cancel meeting'));
  expect(alert.mock.calls[0][0]).toBe('Cancel the meeting? The other person will see it.');
});

it('tells the user when an answer fails', async () => {
  (respondToRequest as jest.Mock).mockRejectedValueOnce(new Error('gone'));
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await render(<InboxScreen />);
  await fireEvent.press(await screen.findByText('Accept'));
  expect(alert).toHaveBeenCalledWith(expect.stringMatching(/Something went wrong/));
});

it('shows an empty state when loading fails', async () => {
  (myRequests as jest.Mock).mockRejectedValue(new Error('offline'));
  (myMeetings as jest.Mock).mockRejectedValue(new Error('offline'));
  await render(<InboxScreen />);
  expect(await screen.findByText('No requests yet.')).toBeOnTheScreen();
});

it('says when the meeting rules cannot be read, and lists the meetings after a retry', async () => {
  (loadMeetingRules as jest.Mock).mockRejectedValueOnce(new Error('offline'));
  (myMeetings as jest.Mock).mockResolvedValue([
    { id: 'm1', request_id: 'r2', owner_id: 'owner-2', requester_id: ME, starts_at: new Date(Date.now() + 86_400_000).toISOString(), ends_at: new Date(Date.now() + 90_000_000).toISOString(), status: 'scheduled' },
  ]);
  await render(<InboxScreen />);
  expect(await screen.findByText('We could not load your meetings.')).toBeOnTheScreen();
  expect(screen.queryByText('Upcoming meetings')).toBeNull();
  await fireEvent.press(screen.getByText('Try again'));
  expect(await screen.findByText('Upcoming meetings')).toBeOnTheScreen();
  expect(screen.getByText('Cancel meeting')).toBeOnTheScreen();
  expect(screen.queryByText('We could not load your meetings.')).toBeNull();
  expect(myMeetings).toHaveBeenCalledWith(MEETING_RULES.joinClosesAfterMs);
});

it('says when the meetings cannot be read', async () => {
  (myMeetings as jest.Mock).mockRejectedValue(new Error('offline'));
  await render(<InboxScreen />);
  expect(await screen.findByText('We could not load your meetings.')).toBeOnTheScreen();
});

it('offers no Cancel for a meeting that has started', async () => {
  (myMeetings as jest.Mock).mockResolvedValue([
    { id: 'm1', request_id: 'r2', owner_id: 'owner-2', requester_id: ME, starts_at: new Date(Date.now() - 60_000).toISOString(), ends_at: new Date(Date.now() + 3_540_000).toISOString(), status: 'scheduled' },
  ]);
  await render(<InboxScreen />);
  expect(await screen.findByText('Upcoming meetings')).toBeOnTheScreen();
  expect(screen.queryByText('Cancel meeting')).toBeNull();
});

it('keeps meetings listed when names fail to load', async () => {
  (displayNames as jest.Mock).mockRejectedValue(new Error('offline'));
  (myMeetings as jest.Mock).mockResolvedValue([
    { id: 'm1', request_id: 'r2', owner_id: 'owner-2', requester_id: ME, starts_at: new Date(Date.now() + 86_400_000).toISOString(), ends_at: new Date(Date.now() + 90_000_000).toISOString(), status: 'scheduled' },
  ]);
  await render(<InboxScreen />);
  expect(await screen.findByText('Upcoming meetings')).toBeOnTheScreen();
  expect(screen.getByText('Cancel meeting')).toBeOnTheScreen();
});

describe('joining a video meeting', () => {
  const soon = () => ({
    id: 'm9',
    request_id: 'r2',
    owner_id: 'owner-2',
    requester_id: ME,
    starts_at: new Date(Date.now() + 5 * 60_000).toISOString(),
    ends_at: new Date(Date.now() + 35 * 60_000).toISOString(),
    status: 'scheduled' as const,
  });

  async function pressJoinAndConfirm(alert: jest.SpyInstance) {
    await fireEvent.press(await screen.findByText('Join'));
    expect(alert.mock.calls[0][0]).toBe('Before the call');
    const buttons = alert.mock.calls[0][2];
    await act(async () => buttons[1].onPress());
  }

  it('shows a safety note, then opens the private room', async () => {
    (myMeetings as jest.Mock).mockResolvedValue([soon()]);
    (joinMeeting as jest.Mock).mockResolvedValue('https://x.daily.co/bh?t=1');
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await render(<InboxScreen />);
    await pressJoinAndConfirm(alert);
    expect(joinMeeting).toHaveBeenCalledWith('m9');
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith('https://x.daily.co/bh?t=1');
  });

  it('shows the safety checklist before the first meeting with a person', async () => {
    (hasMetBefore as jest.Mock).mockResolvedValue(false);
    (myMeetings as jest.Mock).mockResolvedValue([soon()]);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await render(<InboxScreen />);
    await fireEvent.press(await screen.findByText('Join'));
    expect(hasMetBefore).toHaveBeenCalledWith('owner-2', expect.any(String));
    expect(await screen.findByText('Before your first call with her')).toBeOnTheScreen();
    const go = screen.getByRole('button', { name: 'Continue to the call' });
    expect(go).toBeDisabled();
    for (const label of [
      'I will not send money or share bank details',
      'I will not show my address, documents or car plates',
      'If we meet in person, the first time is in a public place',
      'Someone I trust knows about this call',
    ]) {
      await fireEvent(screen.getByLabelText(label), 'valueChange', true);
    }
    await fireEvent.press(go);
    expect(alert.mock.calls[0][0]).toBe('Before the call');
    // Confirmed once: joining the same meeting again skips the checklist.
    await fireEvent.press(screen.getByText('Join'));
    expect(alert).toHaveBeenCalledTimes(2);
  });

  it('can leave the checklist without joining, or open the safety tips', async () => {
    (hasMetBefore as jest.Mock).mockResolvedValue(false);
    (myMeetings as jest.Mock).mockResolvedValue([soon()]);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await render(<InboxScreen />);
    await fireEvent.press(await screen.findByText('Join'));
    await fireEvent.press(await screen.findByRole('button', { name: 'Cancel' }));
    expect(alert).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Join'));
    await fireEvent.press(await screen.findByText('Safety tips'));
    expect(mockRouter.push).toHaveBeenCalledWith('/safety');
    expect(alert).not.toHaveBeenCalled();
  });

  it.each([
    ['too_early', /not open yet/],
    ['video_unavailable', /video service is unavailable/],
    ['weird', /Something went wrong/],
  ])('explains a %s error', async (code, text) => {
    (myMeetings as jest.Mock).mockResolvedValue([soon()]);
    (joinMeeting as jest.Mock).mockRejectedValue(new ApiError(code));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await render(<InboxScreen />);
    await pressJoinAndConfirm(alert);
    expect(alert.mock.calls[1][0]).toMatch(text);
  });

  it('hides meetings that are over and opens Join when the time comes', async () => {
    jest.useFakeTimers({ now: Date.now(), doNotFake: ['nextTick', 'setImmediate'] });
    const old = { ...soon(), id: 'old', starts_at: new Date(Date.now() - 13 * 3_600_000).toISOString() };
    const later = { ...soon(), starts_at: new Date(Date.now() + 11 * 60_000).toISOString() };
    (myMeetings as jest.Mock).mockResolvedValue([old, later]);
    await render(<InboxScreen />);
    expect(await screen.findByText(/opens 10 minutes before/)).toBeOnTheScreen();
    expect(screen.getAllByText('Cancel meeting')).toHaveLength(1);
    await act(async () => jest.advanceTimersByTime(60_000));
    expect(screen.getByText('Join')).toBeOnTheScreen();
    jest.useRealTimers();
  });

  it('says when the room opens for later meetings', async () => {
    (myMeetings as jest.Mock).mockResolvedValue([{ ...soon(), starts_at: new Date(Date.now() + 3_600_000).toISOString() }]);
    await render(<InboxScreen />);
    expect(await screen.findByText(/opens 10 minutes before/)).toBeOnTheScreen();
    expect(screen.queryByText('Join')).toBeNull();
  });
});
