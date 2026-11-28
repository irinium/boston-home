import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { supabaseRequestSettings } from '@/features/request-controls/api';

import { ME, signIn } from '../auth-mock';
import { mockRouter } from '../expo-router-mock';
import RequestSettingsScreen from '@/app/request-settings';

jest.mock('@/providers/auth', () => require('../auth-mock'));
jest.mock('@/features/request-controls/api', () => ({
  supabaseRequestSettings: { load: jest.fn(), save: jest.fn() },
}));

const load = supabaseRequestSettings.load as jest.Mock;
const save = supabaseRequestSettings.save as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  signIn({ has_listing: true });
  load.mockResolvedValue({ verifiedOnly: false, maxKm: null, metOnly: false });
  save.mockResolvedValue(undefined);
});

it('edits and saves who may send requests', async () => {
  await render(<RequestSettingsScreen />);
  expect(await screen.findByText(/Choose who may send you requests/)).toBeOnTheScreen();
  expect(load).toHaveBeenCalledWith(ME);
  expect(screen.queryByText(/do not see your listing. Existing requests stay/)).toBeNull();

  await fireEvent(screen.getByLabelText('Verified only'), 'valueChange', true);
  await fireEvent(screen.getByLabelText('Only with the “Met in video” badge'), 'valueChange', true);
  await fireEvent.press(screen.getByText('Within 50 km'));
  expect(screen.getByText(/Existing requests stay/)).toBeOnTheScreen();

  await fireEvent.press(screen.getByText('Save'));
  expect(save).toHaveBeenCalledWith(ME, { verifiedOnly: true, maxKm: 50, metOnly: true });
  expect(await screen.findByText('Saved.')).toBeOnTheScreen();

  await fireEvent.press(screen.getByText('Anywhere'));
  expect(screen.queryByText('Saved.')).toBeNull();
});

it('shows a save error', async () => {
  save.mockRejectedValueOnce(new Error('offline'));
  await render(<RequestSettingsScreen />);
  await fireEvent.press(await screen.findByText('Within 25 km'));
  await fireEvent.press(screen.getByText('Save'));
  expect(await screen.findByText(/Something went wrong/)).toBeOnTheScreen();
  expect(screen.queryByText('Saved.')).toBeNull();
});

it('asks for a listing first', async () => {
  load.mockResolvedValue(null);
  await render(<RequestSettingsScreen />);
  expect(await screen.findByText('Create your listing first.')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('My listing'));
  expect(mockRouter.push).toHaveBeenCalledWith('/editor');
});

it('shows a load error and retries', async () => {
  load.mockRejectedValueOnce(new Error('offline'));
  await render(<RequestSettingsScreen />);
  expect(await screen.findByText(/Something went wrong/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Try again'));
  await waitFor(() => expect(screen.getByText(/Choose who may send you requests/)).toBeOnTheScreen());
  expect(load).toHaveBeenCalledTimes(2);
});
