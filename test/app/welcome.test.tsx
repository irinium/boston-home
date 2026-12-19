import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as RN from 'react-native';

import { resetWelcome } from '@/features/welcome';
import i18n from '@/i18n';
import { searchListings } from '@/lib/api';

import { mockAuth, signIn, signOutState } from '../auth-mock';
import { mockRouter, mockStackOptions, resetStackOptions } from '../expo-router-mock';
import { listing } from '../fixtures';
import ShowcaseScreen from '@/app/index';

jest.mock('@/providers/auth', () => require('../auth-mock'));
jest.mock('@/lib/api');

beforeEach(() => {
  jest.clearAllMocks();
  resetWelcome();
  resetStackOptions();
  signOutState();
  (searchListings as jest.Mock).mockResolvedValue([listing()]);
});

it('shows a guest what the service is, then the listings', async () => {
  await render(<ShowcaseScreen />);
  expect(screen.getByText('A shared home starts with a conversation.')).toBeOnTheScreen();
  expect(mockStackOptions()).toMatchObject({ headerShown: false });
  expect(screen.getByLabelText('Boston Home: two swallows')).toBeOnTheScreen();
  expect(screen.getByText('Listing')).toBeOnTheScreen();
  expect(screen.getByText('Video meeting')).toBeOnTheScreen();
  // Each step shows a photo instead of a number.
  for (const key of ['listing', 'request', 'meeting']) expect(screen.getByTestId(`welcome-photo-${key}`)).toBeOnTheScreen();
  expect(screen.queryByText('01')).toBeNull();
  expect(screen.queryByText('Looking for a calm home')).toBeNull();
  await act(async () => fireEvent.press(screen.getByText('Browse listings')));
  expect(await screen.findByText('Looking for a calm home')).toBeOnTheScreen();
  expect(mockStackOptions()).toMatchObject({ headerShown: true });
});

it('lets a guest change the app language on the welcome screen', async () => {
  await render(<ShowcaseScreen />);
  await act(async () => fireEvent.press(screen.getByText('Українська')));
  expect(i18n.language).toBe('uk');
  expect(screen.queryByText('A shared home starts with a conversation.')).toBeNull();
  await act(async () => fireEvent.press(screen.getByText('English')));
  expect(screen.getByText('A shared home starts with a conversation.')).toBeOnTheScreen();
});

it('keeps the welcome passed for the rest of the run', async () => {
  await render(<ShowcaseScreen />);
  await act(async () => fireEvent.press(screen.getByText('Browse listings')));
  // A second mount, as when she comes back to the home screen.
  await render(<ShowcaseScreen />);
  expect(await screen.findByText('Looking for a calm home')).toBeOnTheScreen();
  expect(screen.queryByText('A shared home starts with a conversation.')).toBeNull();
});

it('leads to sign-in', async () => {
  await render(<ShowcaseScreen />);
  await act(async () => fireEvent.press(screen.getByText('Sign in')));
  expect(mockRouter.push).toHaveBeenCalledWith('/sign-in');
});

it('moves between the steps with the dots and by swiping', async () => {
  await render(<ShowcaseScreen />);
  const dot = (n: number) => screen.getByLabelText(`Step ${n} of 3`);
  expect(dot(1)).toBeSelected();
  await act(async () => fireEvent.press(dot(3)));
  expect(dot(3)).toBeSelected();
  expect(dot(1)).not.toBeSelected();
  await act(async () => fireEvent(screen.getByTestId('welcome-steps'), 'momentumScrollEnd', { nativeEvent: { contentOffset: { x: 0 } } }));
  expect(dot(1)).toBeSelected();
});

it('uses the light mark in dark mode', async () => {
  jest.spyOn(RN, 'useColorScheme').mockReturnValue('dark');
  await render(<ShowcaseScreen />);
  expect(screen.getByLabelText('Boston Home: two swallows')).toBeOnTheScreen();
});

it('is never shown to a member', async () => {
  signIn();
  await render(<ShowcaseScreen />);
  expect(screen.queryByText('A shared home starts with a conversation.')).toBeNull();
  expect(await screen.findByText('Looking for a calm home')).toBeOnTheScreen();
});

it('waits for the session before treating her as a guest', async () => {
  mockAuth.ready = false;
  try {
    await render(<ShowcaseScreen />);
    expect(screen.queryByText('A shared home starts with a conversation.')).toBeNull();
  } finally {
    mockAuth.ready = true;
  }
});
