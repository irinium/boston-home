import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { myListingConsent, withdrawListingConsent } from '@/features/consent/api';
import { ConsentWithdraw } from '@/features/consent/components/consent-withdraw';

jest.mock('@/features/consent/api', () => ({
  myListingConsent: jest.fn(),
  giveListingConsent: jest.fn(),
  withdrawListingConsent: jest.fn(),
}));

const status = myListingConsent as jest.Mock;
const withdraw = withdrawListingConsent as jest.Mock;
const GIVEN = { current_version: 1, given: true, given_at: '2026-11-28T10:00:00Z', policy_version: 1 };

beforeEach(() => {
  jest.clearAllMocks();
  status.mockResolvedValue(GIVEN);
  withdraw.mockResolvedValue(true);
});

const confirm = async (alert: jest.SpyInstance) => act(async () => alert.mock.calls.at(-1)![2][1].onPress());

it('shows the consent in force and withdraws it after confirming', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  const onWithdrawn = jest.fn();
  await render(<ConsentWithdraw onWithdrawn={onWithdrawn} />);
  expect(await screen.findByText(/Consent to publish my listing given on/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Withdraw consent'));
  expect(alert.mock.calls[0][0]).toBe('Withdraw your consent?');
  expect(withdraw).not.toHaveBeenCalled();
  status.mockResolvedValue({ ...GIVEN, given: false, given_at: null });
  await confirm(alert);
  expect(withdraw).toHaveBeenCalled();
  expect(onWithdrawn).toHaveBeenCalled();
  expect(await screen.findByText('Consent withdrawn. Your listing is paused.')).toBeOnTheScreen();
});

it('says when withdrawing fails', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  withdraw.mockRejectedValue(new Error('offline'));
  await render(<ConsentWithdraw />);
  await fireEvent.press(await screen.findByText('Withdraw consent'));
  await confirm(alert);
  expect(await screen.findByText('Something went wrong. Please try again.')).toBeOnTheScreen();
});

it('shows nothing without a consent in force', async () => {
  status.mockResolvedValue({ ...GIVEN, given: false, given_at: null });
  await render(<ConsentWithdraw />);
  await act(async () => {});
  expect(screen.queryByText('Withdraw consent')).toBeNull();
});
