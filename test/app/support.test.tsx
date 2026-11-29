import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import Support from '@/app/support';
import { LegalLinks } from '@/features/legal/components/legal-links';
import { SupportScreen } from '@/features/support';

import { mockRouter } from '../expo-router-mock';

beforeEach(() => jest.clearAllMocks());

it('shows what to do when she feels unsafe and links the safety tips', async () => {
  await render(<SupportScreen email="help@example.com" />);
  expect(screen.getByText('If you feel unsafe')).toBeOnTheScreen();
  expect(screen.getByText(/Serious reports are reviewed within 24 hours/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Safety tips'));
  expect(mockRouter.push).toHaveBeenCalledWith('/safety');
});

it('opens a prefilled email to support with only the app version and platform', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await render(<SupportScreen email="help@example.com" />);
  expect(screen.getByText('help@example.com')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Write an email'));
  const url = open.mock.calls[0][0];
  expect(url).toMatch(/^mailto:help@example\.com\?subject=Support%20request&body=/);
  expect(decodeURIComponent(url)).toMatch(/App version: .+ · (ios|android|web)$/);
  expect(screen.queryByText(/No mail app opened/)).toBeNull();
});

it('keeps the address on screen when no mail app opens', async () => {
  jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no handler'));
  await render(<SupportScreen email="help@example.com" />);
  await fireEvent.press(screen.getByText('Write an email'));
  expect(screen.getByText('No mail app opened. Write to help@example.com from any mail service.')).toBeOnTheScreen();
});

it('says so when the build has no support address', async () => {
  // EXPO_PUBLIC_SUPPORT_EMAIL is not set in tests.
  await render(<Support />);
  expect(screen.getByText('The support address is not set up in this version of the app.')).toBeOnTheScreen();
  expect(screen.queryByText('Write an email')).toBeNull();
});

it('is linked next to the Terms before sign-in, and only where asked for', async () => {
  await render(<LegalLinks withSupport />);
  await fireEvent.press(screen.getByText('Help and support'));
  expect(mockRouter.push).toHaveBeenCalledWith('/support');
  await render(<LegalLinks />);
  expect(screen.queryByText('Help and support')).toBeNull();
});
