import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { blockUser } from '@/lib/api';

import { mockRouter } from '../../../test/expo-router-mock';

import { answerCheckin, pendingCheckins } from './api';
import { MeetingCheckins } from './meeting-checkins';
import { MetInVideoBadge } from './met-in-video-badge';

jest.mock('./api', () => ({ pendingCheckins: jest.fn(), answerCheckin: jest.fn(async () => {}) }));
jest.mock('@/lib/api', () => ({ blockUser: jest.fn(async () => {}) }));

const pending = pendingCheckins as jest.Mock;
const ROW = { meeting_id: 'm1', request_id: 'r1', other_id: 'u2', starts_at: '2026-11-20T10:00:00Z' };

beforeEach(() => {
  jest.clearAllMocks();
  pending.mockResolvedValue([ROW]);
});

async function show() {
  await render(<MeetingCheckins me="me" />);
  await act(async () => {});
}

it('asks whether everything was OK and hides the card once answered', async () => {
  await show();
  expect(screen.getByText('Is everything OK?')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Everything is fine'));
  expect(answerCheckin).toHaveBeenCalledWith('m1', 'ok');
  expect(screen.queryByText('Is everything OK?')).toBeNull();
});

it('opens the report form for that meeting without storing an answer, so the card stays until the report is sent', async () => {
  await show();
  await fireEvent.press(screen.getByText('Report'));
  expect(answerCheckin).not.toHaveBeenCalled();
  expect(screen.getByText('Is everything OK?')).toBeOnTheScreen();
  expect(mockRouter.push).toHaveBeenCalledWith({
    pathname: '/report',
    params: { reportedId: 'u2', requestId: 'r1', meetingId: 'm1' },
  });
});

it('blocks her after confirmation', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await show();
  await fireEvent.press(screen.getByText('Block'));
  const buttons = alert.mock.calls[0][2]!;
  await act(async () => buttons[1].onPress!());
  expect(blockUser).toHaveBeenCalledWith('me', 'u2');
  expect(answerCheckin).toHaveBeenCalledWith('m1', 'block');
});

it('tells her when blocking fails and keeps the card', async () => {
  (blockUser as jest.Mock).mockRejectedValueOnce(new Error('offline'));
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await show();
  await fireEvent.press(screen.getByText('Block'));
  await act(async () => alert.mock.calls[0][2]![1].onPress!());
  expect(alert).toHaveBeenLastCalledWith('Something went wrong. Please try again.');
  expect(answerCheckin).not.toHaveBeenCalled();
  expect(screen.getByText('Is everything OK?')).toBeOnTheScreen();
});

it('shows nothing without a session, without pending meetings, or when loading fails', async () => {
  const view = await render(<MeetingCheckins me={undefined} />);
  expect(pending).not.toHaveBeenCalled();
  pending.mockResolvedValueOnce([]);
  await view.rerender(<MeetingCheckins me="me" />);
  await act(async () => {});
  expect(screen.queryByText('Is everything OK?')).toBeNull();
  pending.mockRejectedValueOnce(new Error('offline'));
  await render(<MeetingCheckins me="other" />);
  await act(async () => {});
  expect(screen.queryByText('Is everything OK?')).toBeNull();
});

it('ignores a failure to save the answer', async () => {
  (answerCheckin as jest.Mock).mockRejectedValueOnce(new Error('offline'));
  await show();
  await fireEvent.press(screen.getByText('Everything is fine'));
  expect(screen.queryByText('Is everything OK?')).toBeNull();
});

it('shows the badge only when she has met someone in video', async () => {
  const view = await render(<MetInVideoBadge visible />);
  expect(screen.getByText('✓ Met in video')).toBeOnTheScreen();
  await view.rerender(<MetInVideoBadge visible={null} />);
  expect(screen.queryByText('✓ Met in video')).toBeNull();
});
