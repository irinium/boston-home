import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { supabaseHiddenCountries } from '@/features/country-hiding/api';

import { ME, signIn } from '../auth-mock';
import { mockRouter } from '../expo-router-mock';
import HideCountriesScreen from '@/app/hide-countries';

jest.mock('@/providers/auth', () => require('../auth-mock'));
jest.mock('@/features/country-hiding/api', () => ({
  supabaseHiddenCountries: { load: jest.fn(), save: jest.fn() },
}));

const load = supabaseHiddenCountries.load as jest.Mock;
const save = supabaseHiddenCountries.save as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  signIn({ has_listing: true });
  load.mockResolvedValue({ codes: [], ownCountry: 'UA' });
  save.mockResolvedValue(undefined);
});

it('adds her own country and countries picked by name, removes one and saves', async () => {
  await render(<HideCountriesScreen />);
  expect(await screen.findByText('Your listing is visible in every country.')).toBeOnTheScreen();
  expect(load).toHaveBeenCalledWith(ME);
  expect(screen.getByText(/harder to find from these countries, not impossible/)).toBeOnTheScreen();

  await fireEvent.press(screen.getByText('Add my country (Ukraine)'));
  expect(screen.queryByText('Add my country (Ukraine)')).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Add a country'), 'rus');
  await fireEvent.press(screen.getByText('Russia'));
  expect(screen.getByLabelText('Add a country').props.value).toBe('');
  await fireEvent.changeText(screen.getByLabelText('Add a country'), 'Bela');
  await fireEvent.press(screen.getByText('Belarus'));
  // Countries already on the list are not suggested again.
  await fireEvent.changeText(screen.getByLabelText('Add a country'), 'ukr');
  expect(screen.getByText('No country matches.')).toBeOnTheScreen();

  await fireEvent.press(screen.getByText('Belarus ×'));
  await fireEvent.press(screen.getByText('Save'));
  expect(save).toHaveBeenCalledWith(ME, ['UA', 'RU']);
  expect(await screen.findByText('Saved.')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Russia ×'));
  expect(screen.queryByText('Saved.')).toBeNull();
});

it('shows a save error', async () => {
  load.mockResolvedValue({ codes: ['RU'], ownCountry: 'PL' });
  save.mockRejectedValueOnce(new Error('offline'));
  await render(<HideCountriesScreen />);
  await fireEvent.press(await screen.findByText('Russia ×'));
  await fireEvent.press(screen.getByText('Save'));
  expect(await screen.findByText(/Something went wrong/)).toBeOnTheScreen();
});

it('asks for a listing first', async () => {
  load.mockResolvedValue(null);
  await render(<HideCountriesScreen />);
  expect(await screen.findByText('Create your listing first.')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('My listing'));
  expect(mockRouter.push).toHaveBeenCalledWith('/editor');
});

it('shows a load error and retries', async () => {
  load.mockRejectedValueOnce(new Error('offline'));
  await render(<HideCountriesScreen />);
  expect(await screen.findByText(/Something went wrong/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Try again'));
  await waitFor(() => expect(screen.getByText(/will not see your listing/)).toBeOnTheScreen());
  expect(load).toHaveBeenCalledTimes(2);
});
