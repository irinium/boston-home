import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { myEmailSettings, saveEmailSettings } from './api';
import { EmailSettings } from './email-settings';
import { mockPaidMode } from '../../../test/paid-mode-mock';

jest.mock('./api', () => ({ myEmailSettings: jest.fn(), saveEmailSettings: jest.fn() }));
const load = myEmailSettings as jest.Mock;
const save = saveEmailSettings as jest.Mock;

beforeEach(() => jest.clearAllMocks());

const toggle = () => screen.getByLabelText('Email me about new requests');

it('shows her setting and saves a change', async () => {
  load.mockResolvedValue({ locale: 'en', requestEmails: true });
  save.mockResolvedValue(undefined);
  await render(<EmailSettings />);
  await act(async () => {});
  expect(toggle().props.value).toBe(true);
  await fireEvent(toggle(), 'valueChange', false);
  expect(save).toHaveBeenCalledWith({ requestEmails: false });
  expect(toggle().props.value).toBe(false);
  expect(screen.getByText(/never show names/)).toBeOnTheScreen();
});

it('puts the switch back and says so when saving fails', async () => {
  load.mockResolvedValue({ locale: 'en', requestEmails: true });
  save.mockRejectedValue(new Error('offline'));
  await render(<EmailSettings />);
  await act(async () => {});
  await fireEvent(toggle(), 'valueChange', false);
  expect(toggle().props.value).toBe(true);
  expect(screen.getByText('Could not save. Please try again.')).toBeOnTheScreen();
});

it('stays disabled when the setting cannot be loaded', async () => {
  load.mockRejectedValue(new Error('offline'));
  const view = await render(<EmailSettings />);
  await act(async () => {});
  expect(toggle().props.disabled).toBe(true);
  expect(screen.getByText('Could not save. Please try again.')).toBeOnTheScreen();
  await view.unmount();
});

it('does not mention receipts while the app is free', async () => {
  mockPaidMode.paid = false;
  load.mockResolvedValue({ locale: 'en', requestEmails: true });
  await render(<EmailSettings />);
  await act(async () => {});
  expect(screen.getByText('Emails never show names or messages. Account notices are always sent.')).toBeOnTheScreen();
});
