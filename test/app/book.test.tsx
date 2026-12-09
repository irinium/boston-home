import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

import BookMeetingScreen from '@/app/book/[requestId]';
import { myRulesStatus } from '@/features/rules/api';
import { ApiError, bookableStarts, bookMeeting, meetingPrice } from '@/lib/api';

import { mockAuth } from '../auth-mock';

import { mockRouter, setParams } from '../expo-router-mock';

jest.mock('@/lib/api', () => ({
  ...jest.requireActual('@/lib/api'),
  bookableStarts: jest.fn(),
  bookMeeting: jest.fn(),
  meetingPrice: jest.fn(),
}));
jest.mock('@/features/rules/api', () => ({ myRulesStatus: jest.fn() }));
jest.mock('@/features/meeting-rules/api', () => ({
  loadMeetingRules: jest.fn(async () => require('../fixtures').MEETING_RULES),
  clearMeetingRules: jest.fn(),
}));
jest.mock('@/providers/auth', () => require('../auth-mock'));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const inTwoDays = () => {
  const d = new Date();
  d.setDate(d.getDate() + 2);
  d.setHours(10, 0, 0, 0);
  return d;
};

beforeEach(() => {
  jest.clearAllMocks();
  setParams({ requestId: 'r1' });
  const start = inTwoDays();
  (bookableStarts as jest.Mock).mockResolvedValue([start, new Date(start.getTime() + 1_800_000)]);
  (meetingPrice as jest.Mock).mockResolvedValue(0);
  (bookMeeting as jest.Mock).mockResolvedValue('m1');
  (myRulesStatus as jest.Mock).mockResolvedValue({ current_version: 1, accepted: true, accepted_at: '2026-11-01T00:00:00Z' });
});

it('offers the starts the database allows and books one', async () => {
  await render(<BookMeetingScreen />);
  const options = await screen.findAllByRole('checkbox');
  expect(options).toHaveLength(2);
  expect(bookableStarts).toHaveBeenCalledWith('r1');
  await fireEvent.press(screen.getByText('Book'));
  expect(bookMeeting).not.toHaveBeenCalled();
  await fireEvent.press(options[1]);
  await fireEvent.press(screen.getByText('Book'));
  const [requestId, start, price] = (bookMeeting as jest.Mock).mock.calls[0];
  expect(requestId).toBe('r1');
  expect(price).toBe(0);
  expect(start.getHours()).toBe(10);
  expect(start.getMinutes()).toBe(30);
  expect(mockRouter.back).toHaveBeenCalled();
});

it.each([
  ['slot_taken', /just taken/],
  ['too_soon', /30 minutes/],
  ['weird', /Something went wrong/],
])('explains a %s error', async (code, text) => {
  (bookMeeting as jest.Mock).mockRejectedValue(new ApiError(code));
  await render(<BookMeetingScreen />);
  await fireEvent.press((await screen.findAllByRole('checkbox'))[0]);
  await fireEvent.press(screen.getByText('Book'));
  expect(await screen.findByText(text)).toBeOnTheScreen();
});

it('says when there is no free time, also when loading fails', async () => {
  (bookableStarts as jest.Mock).mockRejectedValue(new Error('offline'));
  await render(<BookMeetingScreen />);
  expect(await screen.findByText(/not marked any free time/)).toBeOnTheScreen();
});

it('shows a loading state until free time arrives', async () => {
  (bookableStarts as jest.Mock).mockReturnValue(new Promise(() => {}));
  const { unmount } = await render(<BookMeetingScreen />);
  expect(screen.getByText('Loading…')).toBeOnTheScreen();
  await unmount();
});

it('shows the price of a repeat meeting, asks first and refreshes the balance', async () => {
  (meetingPrice as jest.Mock).mockResolvedValue(1);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await render(<BookMeetingScreen />);
  expect(await screen.findByText(/costs 1 credit/)).toBeOnTheScreen();
  await fireEvent.press((await screen.findAllByRole('checkbox'))[0]);
  await fireEvent.press(screen.getByText('Book'));
  expect(bookMeeting).not.toHaveBeenCalled();
  expect(alert.mock.calls[0][0]).toBe('Book for 1 credit?');
  await act(async () => alert.mock.calls[0][2]![1].onPress!());
  expect((bookMeeting as jest.Mock).mock.calls[0][2]).toBe(1);
  expect(mockAuth.refreshAccount).toHaveBeenCalled();
});

it('reads the price again when it changed after she saw it, and asks before the next booking', async () => {
  (meetingPrice as jest.Mock).mockResolvedValueOnce(0).mockResolvedValueOnce(1);
  (bookMeeting as jest.Mock).mockRejectedValueOnce(new ApiError('price_changed'));
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await render(<BookMeetingScreen />);
  await fireEvent.press((await screen.findAllByRole('checkbox'))[0]);
  await fireEvent.press(screen.getByText('Book'));
  expect((bookMeeting as jest.Mock).mock.calls[0][2]).toBe(0);
  expect(await screen.findByText(/price of this meeting just changed/)).toBeOnTheScreen();
  expect(await screen.findByText(/costs 1 credit/)).toBeOnTheScreen();
  expect(meetingPrice).toHaveBeenCalledTimes(2);
  expect(mockRouter.back).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Book'));
  expect(alert.mock.calls[0][0]).toBe('Book for 1 credit?');
  expect(bookMeeting).toHaveBeenCalledTimes(1);
});

it('does not book while the price is unknown, and books once a retry reads it', async () => {
  (meetingPrice as jest.Mock).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(1);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await render(<BookMeetingScreen />);
  expect(await screen.findByText(/could not check the price/)).toBeOnTheScreen();
  await fireEvent.press((await screen.findAllByRole('checkbox'))[0]);
  await fireEvent.press(screen.getByText('Book'));
  expect(bookMeeting).not.toHaveBeenCalled();
  expect(alert).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Try again'));
  expect(await screen.findByText(/costs 1 credit/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Book'));
  expect(alert.mock.calls[0][0]).toBe('Book for 1 credit?');
  expect(bookMeeting).not.toHaveBeenCalled();
});

it('does not book while the price is still loading', async () => {
  (meetingPrice as jest.Mock).mockReturnValue(new Promise(() => {}));
  const { unmount } = await render(<BookMeetingScreen />);
  expect(await screen.findByText(/Checking the price/)).toBeOnTheScreen();
  await fireEvent.press((await screen.findAllByRole('checkbox'))[0]);
  await fireEvent.press(screen.getByText('Book'));
  expect(bookMeeting).not.toHaveBeenCalled();
  await unmount();
});

it('asks for the community rules before booking when they are not accepted', async () => {
  (myRulesStatus as jest.Mock).mockResolvedValue({ current_version: 1, accepted: false, accepted_at: null });
  await render(<BookMeetingScreen />);
  await fireEvent.press((await screen.findAllByRole('checkbox'))[0]);
  await fireEvent.press(screen.getByText('Book'));
  expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/rules', params: { need: 'accept' } });
  expect(bookMeeting).not.toHaveBeenCalled();
});
