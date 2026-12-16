import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { mockPaidMode } from '../paid-mode-mock';

import { myRulesStatus } from '@/features/rules/api';
import { ApiError, recordBlockedMessage, sendRequest } from '@/lib/api';

import { mockAuth, signIn } from '../auth-mock';
import { mockRouter, setParams } from '../expo-router-mock';
import RequestScreen from '@/app/request/[listingId]';

jest.mock('@/providers/auth', () => require('../auth-mock'));
jest.mock('@/lib/api', () => ({
  ...jest.requireActual('@/lib/api'),
  sendRequest: jest.fn(),
  recordBlockedMessage: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/rules/api', () => ({ myRulesStatus: jest.fn() }));

const send = sendRequest as jest.Mock;
const recordBlocked = recordBlockedMessage as jest.Mock;

const rulesStatus = myRulesStatus as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  rulesStatus.mockResolvedValue({ current_version: 1, accepted: true, accepted_at: '2026-11-28T00:00:00Z' });
  signIn();
  setParams({ listingId: 'l1' });
});

it('blocks sending while the message contains contact details', async () => {
  await render(<RequestScreen />);
  expect(screen.getByText(/only after the video meeting/)).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByDisplayValue(''), 'мій тг anna');
  expect(screen.getByText(/Please remove contact details/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('I’d like to meet'));
  expect(send).not.toHaveBeenCalled();
  expect(recordBlocked).toHaveBeenCalledWith('мій тг anna');
});

it('reports a message the server blocks for contact details', async () => {
  send.mockRejectedValue(new ApiError('contact_info_not_allowed'));
  await render(<RequestScreen />);
  await fireEvent.changeText(screen.getByDisplayValue(''), 'Hello from Anna');
  await fireEvent.press(screen.getByText('I’d like to meet'));
  expect(await screen.findAllByText(/Please remove contact details/)).not.toHaveLength(0);
  expect(recordBlocked).toHaveBeenCalledWith('Hello from Anna');
});

it('sends, refreshes credits and closes after a moment', async () => {
  jest.useFakeTimers();
  send.mockResolvedValue('req-1');
  await render(<RequestScreen />);
  await fireEvent.changeText(screen.getByDisplayValue(''), 'Hello, a calm home!');
  await fireEvent.press(screen.getByText('I’d like to meet'));
  expect(send).toHaveBeenCalledWith('l1', 'Hello, a calm home!');
  expect(mockAuth.refreshAccount).toHaveBeenCalled();
  expect(screen.getByText(/Request sent/)).toBeOnTheScreen();
  await act(async () => jest.advanceTimersByTime(1500));
  expect(mockRouter.back).toHaveBeenCalled();
  jest.useRealTimers();
});

it('does not mention credits after sending while the app is free', async () => {
  mockPaidMode.paid = false;
  send.mockResolvedValue('req-1');
  await render(<RequestScreen />);
  await fireEvent.changeText(screen.getByDisplayValue(''), 'Hello, a calm home!');
  await fireEvent.press(screen.getByText('I’d like to meet'));
  expect(await screen.findByText('Request sent.')).toBeOnTheScreen();
});

it.each([
  ['rate_limited', /today’s request limit/],
  ['request_exists', /already sent a request/],
  ['something_new', /Something went wrong/],
])('shows a friendly message for %s', async (code, text) => {
  send.mockRejectedValue(new ApiError(code));
  await render(<RequestScreen />);
  await fireEvent.changeText(screen.getByDisplayValue(''), 'Hello, a calm home!');
  await fireEvent.press(screen.getByText('I’d like to meet'));
  expect(await screen.findByText(text)).toBeOnTheScreen();
});

it('shows a generic message for network errors', async () => {
  send.mockRejectedValue(new Error('Network request failed'));
  await render(<RequestScreen />);
  await fireEvent.changeText(screen.getByDisplayValue(''), 'Hello, a calm home!');
  await fireEvent.press(screen.getByText('I’d like to meet'));
  expect(await screen.findByText(/Something went wrong/)).toBeOnTheScreen();
});

it('opens the community rules instead of sending when she has not accepted them', async () => {
  rulesStatus.mockResolvedValueOnce({ current_version: 1, accepted: false, accepted_at: null });
  await render(<RequestScreen />);
  await fireEvent.changeText(screen.getByDisplayValue(''), 'Привіт, затишний дім');
  await fireEvent.press(screen.getByText('I’d like to meet'));
  expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/rules', params: { need: 'accept' } });
  expect(send).not.toHaveBeenCalled();
});

it.each(['verification_required', 'profile_incomplete'])('leads to the profile when the server asks for it (%s)', async (code) => {
  send.mockRejectedValue(new ApiError(code));
  await render(<RequestScreen />);
  await fireEvent.changeText(screen.getByDisplayValue(''), 'Hello, a calm home!');
  await fireEvent.press(screen.getByText('I’d like to meet'));
  await fireEvent.press(await screen.findByText('Open my profile'));
  expect(mockRouter.push).toHaveBeenCalledWith('/account');
});

it('offers no profile button for other errors', async () => {
  send.mockRejectedValue(new ApiError('rate_limited'));
  await render(<RequestScreen />);
  await fireEvent.changeText(screen.getByDisplayValue(''), 'Hello, a calm home!');
  await fireEvent.press(screen.getByText('I’d like to meet'));
  expect(await screen.findByText(/request limit/)).toBeOnTheScreen();
  expect(screen.queryByText('Open my profile')).toBeNull();
});

it('asks for a few words before sending and counts what is missing', async () => {
  await render(<RequestScreen />);
  expect(screen.getByText(/Write a few words about yourself/)).toBeOnTheScreen();
  expect(screen.queryByText(/Characters still needed/)).toBeNull();
  await fireEvent.changeText(screen.getByDisplayValue(''), '  Hi  ');
  expect(screen.getByText('Characters still needed: 8')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('I’d like to meet'));
  expect(send).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByDisplayValue('  Hi  '), 'Hi, nice home');
  expect(screen.queryByText(/Characters still needed/)).toBeNull();
});

it('explains a message the server finds too short', async () => {
  send.mockRejectedValue(new ApiError('message_required'));
  await render(<RequestScreen />);
  await fireEvent.changeText(screen.getByDisplayValue(''), 'Hello, a calm home!');
  await fireEvent.press(screen.getByText('I’d like to meet'));
  expect(await screen.findByText('Write at least a few words about yourself.')).toBeOnTheScreen();
});
