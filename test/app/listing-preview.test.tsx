import { render, screen, waitFor } from '@testing-library/react-native';

import ListingPreviewScreen from '@/app/listing-preview';
import { previewDraftStore } from '@/features/listing-editor';
import { signedPhotoUrls } from '@/lib/api';
import { EMPTY_DRAFT } from '@/lib/draft';

import { ME, signIn } from '../auth-mock';
import { mockRouter } from '../expo-router-mock';

jest.mock('@/providers/auth', () => require('../auth-mock'));
jest.mock('@/lib/api');

const signed = signedPhotoUrls as jest.Mock;

const draft = {
  ...EMPTY_DRAFT,
  title: 'A calm home',
  about: 'Two kids and a cat.',
  looking_for: 'Someone kind.',
  country_code: 'IT',
  city: 'Roma',
  target_country_code: 'PL',
  target_city: 'Kraków',
  has_children: true,
  children_count: 2,
  pets: ['cat' as const],
  photo_paths: ['user-me/a.jpg'],
};

beforeEach(() => {
  jest.clearAllMocks();
  signIn({ age_band: '35_44' });
  signed.mockResolvedValue(['https://signed/a.jpg']);
});

it('shows the unsaved draft as a search card and a listing page, marked as a preview', async () => {
  previewDraftStore.set(ME, draft);
  await render(<ListingPreviewScreen />);
  expect(screen.getByText('Preview')).toBeOnTheScreen();
  expect(screen.getByText(/how other members see your listing/)).toBeOnTheScreen();
  expect(screen.getByText('In search results')).toBeOnTheScreen();
  expect(screen.getByText('Listing page')).toBeOnTheScreen();
  // The title shows on the card and on the page.
  expect(screen.getAllByText('A calm home')).toHaveLength(2);
  expect(screen.getAllByText('Roma, IT')).toHaveLength(2);
  expect(screen.getByText('Kraków, PL')).toBeOnTheScreen();
  expect(screen.getByText('Someone kind.')).toBeOnTheScreen();
  expect(screen.getByText('Cat')).toBeOnTheScreen();
  expect(screen.getAllByText(/35–44/).length).toBeGreaterThan(0);
  // Her own photos, signed as for a trusted viewer; no sign-in note.
  await waitFor(() => expect(signed).toHaveBeenCalledWith('listing-photos', ['user-me/a.jpg']));
  expect(screen.queryByText(/visible once you sign in/)).toBeNull();
});

it('is read-only: the request button is disabled, report and block are absent, nothing links', async () => {
  previewDraftStore.set(ME, { ...draft, photo_paths: [] });
  await render(<ListingPreviewScreen />);
  const request = screen.getByRole('button', { name: 'I’d like to meet' });
  expect(request).toBeDisabled();
  expect(screen.queryByText('Report')).toBeNull();
  expect(screen.queryByText('Block')).toBeNull();
  expect(screen.queryByRole('link')).toBeNull();
  expect(signed).not.toHaveBeenCalled();
  expect(mockRouter.push).not.toHaveBeenCalled();
});

it('still shows the listing when photos cannot be signed', async () => {
  signed.mockRejectedValue(new Error('offline'));
  previewDraftStore.set(ME, draft);
  await render(<ListingPreviewScreen />);
  await waitFor(() => expect(signed).toHaveBeenCalled());
  expect(screen.getAllByText('A calm home')).toHaveLength(2);
});

it('explains when there is no draft to preview', async () => {
  jest.spyOn(previewDraftStore, 'get').mockReturnValueOnce(null);
  await render(<ListingPreviewScreen />);
  expect(screen.getByText(/Nothing to preview/)).toBeOnTheScreen();
  expect(signed).not.toHaveBeenCalled();
});

it('shows no age band when her profile has none', async () => {
  signIn({ age_band: null });
  previewDraftStore.set(ME, { ...draft, photo_paths: [] });
  await render(<ListingPreviewScreen />);
  expect(screen.queryByText(/35–44/)).toBeNull();
});

it("does not show one account's unsaved draft to another account on the same phone", async () => {
  previewDraftStore.set('someone-else', { ...draft, title: 'Her private draft' });
  signIn();
  await render(<ListingPreviewScreen />);
  expect(screen.queryByText('Her private draft')).toBeNull();
});
