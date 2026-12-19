import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { signedPhotoUrls } from '@/lib/api';
import { listingCache } from '@/lib/listing-cache';
import { fetchListingDetail, supabaseListingActions } from '@/features/listing-detail/api';

import { signIn, signOutState } from '../auth-mock';
import { mockRouter, setParams } from '../expo-router-mock';
import { listing } from '../fixtures';
import ListingScreen from '@/app/listing/[id]';

jest.mock('@/providers/auth', () => require('../auth-mock'));
jest.mock('@/lib/api');
jest.mock('@/features/listing-detail/api', () => ({
  fetchListingDetail: jest.fn(),
  supabaseListingActions: { block: jest.fn(async () => {}), report: jest.fn() },
}));

const detail = fetchListingDetail as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  signOutState();
  setParams({ id: 'l1' });
  listingCache.put([
    listing({ target_city: 'Milano', target_country_code: 'IT', distance_band: '10_25', looking_for: 'Someone kind.' }),
  ]);
  detail.mockResolvedValue({ photoPaths: ['owner-1/a.jpg'] });
  (signedPhotoUrls as jest.Mock).mockResolvedValue(['https://signed/a.jpg']);
});

it('says the listing is unavailable when it is not in the cache', async () => {
  setParams({ id: 'missing' });
  await render(<ListingScreen />);
  expect(screen.getByText(/no longer available/i)).toBeOnTheScreen();
});

it('shows text to guests, hides photos and sends them to sign-in', async () => {
  await render(<ListingScreen />);
  expect(screen.getByText('Looking for a calm home')).toBeOnTheScreen();
  expect(screen.getByText('Milano, IT')).toBeOnTheScreen();
  expect(screen.getByText('Someone kind.')).toBeOnTheScreen();
  expect(detail).not.toHaveBeenCalled();
  expect(screen.getByText(/visible once you sign in/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('I’d like to meet'));
  expect(mockRouter.push).toHaveBeenCalledWith('/sign-in');
});

it('shows photos, report and block to trusted members', async () => {
  signIn();
  await render(<ListingScreen />);
  await screen.findByText('Block');
  expect(detail).toHaveBeenCalledWith('l1');
  expect(signedPhotoUrls).toHaveBeenCalledWith('listing-photos', ['owner-1/a.jpg']);

  await fireEvent.press(screen.getByText('I’d like to meet'));
  expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/request/[listingId]', params: { listingId: 'l1' } });

  await fireEvent.press(screen.getByText('Report'));
  expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/report', params: { listingId: 'l1' } });

  const alert = jest.spyOn(Alert, 'alert');
  await fireEvent.press(screen.getByText('Block'));
  const buttons = alert.mock.calls[0][2]!;
  await act(async () => buttons[1].onPress!());
  expect(supabaseListingActions.block).toHaveBeenCalledWith('l1');
  expect(mockRouter.back).toHaveBeenCalled();
});

it('handles a listing without photos or optional text', async () => {
  signIn();
  detail.mockResolvedValue(null);
  listingCache.put([listing({ id: 'l2', about: '', looking_for: '', has_children: false, photo_count: 0, age_band: null })]);
  setParams({ id: 'l2' });
  await render(<ListingScreen />);
  expect(screen.getByText('No children')).toBeOnTheScreen();
  await waitFor(() => expect(detail).toHaveBeenCalledWith('l2'));
  expect(signedPhotoUrls).not.toHaveBeenCalled();
});

it('shows household conditions as chips', async () => {
  listingCache.put([
    listing({
      id: 'l3',
      children_age_bands: ['4_11'],
      partner_children: 'welcome',
      partner_pets: 'no_pets',
      pets: ['cat'],
      pet_allergy: true,
      smoking: 'outside_only',
      alcohol: 'no',
      diet: 'vegetarian',
      chronotype: 'night',
      work_mode: 'shifts',
      living_arrangement: 'my_place',
      relocation: 'no',
      move_in: '3_6_months',
      separate_rooms: true,
      expenses: 'proportional',
    }),
  ]);
  setParams({ id: 'l3' });
  await render(<ListingScreen />);
  for (const text of ['Conditions', '4–11 years', 'Partner’s children welcome', 'No partner’s pets', 'Cat', 'Pet allergy', 'Smoke outside only',
    'Don’t drink', 'Vegetarian', 'Night owl', 'Shifts', 'At my place', 'Not moving', 'In 3–6 months', 'Separate rooms',
    'In proportion to income']) {
    expect(screen.getByText(text)).toBeOnTheScreen();
  }
});

it('hides the conditions card when nothing is set', async () => {
  listingCache.put([listing({ id: 'l4', smoking: null })]);
  setParams({ id: 'l4' });
  await render(<ListingScreen />);
  expect(screen.queryByText('Conditions')).toBeNull();
});

it('explains the daily limit and keeps report and block', async () => {
  signIn();
  detail.mockRejectedValue(new Error('rate_limited'));
  await render(<ListingScreen />);
  expect(await screen.findByText(/opened many listings today/)).toBeOnTheScreen();
  // Report and block do not depend on the budget.
  expect(screen.getByText('Block')).toBeOnTheScreen();
  expect(screen.getByText('Report')).toBeOnTheScreen();
  expect(screen.queryByText(/visible once you sign in/)).toBeNull();
});

it('keeps the text and the actions when photos fail to load', async () => {
  signIn();
  detail.mockRejectedValue(new Error('offline'));
  await render(<ListingScreen />);
  expect(screen.getByText('Looking for a calm home')).toBeOnTheScreen();
  await waitFor(() => expect(detail).toHaveBeenCalled());
  expect(screen.getByText('Block')).toBeOnTheScreen();
  expect(screen.queryByText(/opened many listings today/)).toBeNull();
});
