import { fireEvent, render, screen } from '@testing-library/react-native';

import { nativeTranslator } from '@/features/listing-translation/native';
import { listingCache } from '@/lib/listing-cache';

import { signOutState } from '../auth-mock';
import { setParams } from '../expo-router-mock';
import { listing } from '../fixtures';
import ListingScreen from '@/app/listing/[id]';

jest.mock('@/providers/auth', () => require('../auth-mock'));
jest.mock('@/lib/api');
jest.mock('@/features/listing-detail/api', () => ({
  fetchListingDetail: jest.fn(),
  supabaseListingActions: { block: jest.fn(), report: jest.fn() },
}));
jest.mock('@/features/listing-translation/native', () => ({
  nativeTranslator: { detect: jest.fn(), availability: jest.fn(), translate: jest.fn() },
}));

const translator = nativeTranslator as jest.Mocked<typeof nativeTranslator>;
const polish = { title: 'Spokojny dom', about: 'Dwoje dzieci i kot.', looking_for: 'Kogoś miłego.' };
let nextId = 0;

/** A fresh listing id per test, because translations stay cached for the session. */
const open = async (overrides = {}) => {
  const id = `t${++nextId}`;
  listingCache.put([listing({ id, ...polish, ...overrides })]);
  setParams({ id });
  await render(<ListingScreen />);
};

beforeEach(() => {
  jest.clearAllMocks();
  signOutState();
  translator.detect.mockResolvedValue({ language: 'pl', confidence: 0.99 });
  translator.availability.mockResolvedValue('installed');
  translator.translate.mockImplementation(async (texts) => texts.map((text) => `EN ${text}`));
});

it('shows the translation, then the original and back', async () => {
  await open();
  expect(await screen.findByText('EN Spokojny dom')).toBeOnTheScreen();
  expect(screen.getByText('EN Dwoje dzieci i kot.')).toBeOnTheScreen();
  expect(screen.getByText('EN Kogoś miłego.')).toBeOnTheScreen();
  expect(screen.getByText('Translated on your phone')).toBeOnTheScreen();
  expect(translator.translate).toHaveBeenCalledWith(Object.values(polish), 'pl', 'en', false);

  await fireEvent.press(screen.getByText('Show original'));
  expect(screen.getByText('Spokojny dom')).toBeOnTheScreen();
  expect(screen.getByText('Kogoś miłego.')).toBeOnTheScreen();
  expect(screen.queryByText('Translated on your phone')).toBeNull();

  await fireEvent.press(screen.getByText('Show translation'));
  expect(screen.getByText('EN Spokojny dom')).toBeOnTheScreen();
});

it('shows the original without a button when the text is in the app language', async () => {
  translator.detect.mockResolvedValue({ language: 'en', confidence: 0.99 });
  await open();
  await screen.findByText('Spokojny dom');
  expect(translator.detect).toHaveBeenCalled();
  expect(translator.translate).not.toHaveBeenCalled();
  expect(screen.queryByText('Show original')).toBeNull();
  expect(screen.queryByText('Translate')).toBeNull();
});

it('shows the original without a button when translation fails', async () => {
  translator.translate.mockRejectedValue(new Error('notInstalled'));
  await open();
  await screen.findByText('Spokojny dom');
  expect(translator.translate).toHaveBeenCalled();
  expect(screen.queryByText('Show original')).toBeNull();
});

it('translates after she taps Translate when the language must be downloaded', async () => {
  translator.availability.mockResolvedValue('downloadable');
  await open();
  await fireEvent.press(await screen.findByText('Translate'));
  expect(translator.translate).toHaveBeenCalledWith(Object.values(polish), 'pl', 'en', true);
  expect(await screen.findByText('EN Spokojny dom')).toBeOnTheScreen();
  expect(screen.getByText('Show original')).toBeOnTheScreen();
});

it('keeps the offer when she declines the download', async () => {
  translator.availability.mockResolvedValue('downloadable');
  translator.translate.mockRejectedValue(new Error('cancelled'));
  await open();
  await fireEvent.press(await screen.findByText('Translate'));
  expect(await screen.findByText('Translate')).toBeOnTheScreen();
  expect(screen.getByText('Spokojny dom')).toBeOnTheScreen();
});
