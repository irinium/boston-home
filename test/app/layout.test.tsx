import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import * as RN from 'react-native';

import { ME, signIn, signOutState } from '../auth-mock';
import { lastStackScreenOptions } from '../expo-router-mock';
import RootLayout from '@/app/_layout';

jest.mock('@/providers/auth', () => require('../auth-mock'));
// Each session effect is tested in test/shell/session-effects.test.tsx; here one stand-in
// shows that the layout runs them with the signed-in user.
const mockSeen: (string | null)[] = [];
jest.mock('@/shell/session-effects', () => ({
  sessionEffects: [
    {
      key: 'probe',
      Effect: ({ userId }: { userId: string | null }) => {
        mockSeen.push(userId);
        return null;
      },
    },
  ],
}));

// The router mock renders a Stack.Screen's `headerRight`; here we only check that the
// layout renders for both auth states and both color schemes without crashing.
it.each([
  ['light', false],
  ['dark', true],
] as const)('renders in %s mode, signed in: %s', async (scheme, signedIn) => {
  jest.spyOn(RN, 'useColorScheme').mockReturnValue(scheme);
  if (signedIn) signIn();
  else signOutState();
  await render(
    <>
      <RootLayout />
      <Text>layout ok</Text>
    </>,
  );
  expect(screen.getByText('layout ok')).toBeOnTheScreen();
});

it('runs the session effects with the signed-in user, or none', async () => {
  signIn();
  await render(<RootLayout />);
  expect(mockSeen.at(-1)).toBe(ME);
  signOutState();
  await render(<RootLayout />);
  expect(mockSeen.at(-1)).toBeNull();
});

it('gives every sheet a Close button', async () => {
  signIn();
  await render(<RootLayout />);
  // Signed in, the member sheets (booking, filters, report, request, rules) each render one.
  expect(screen.getAllByRole('button', { name: 'Close' }).length).toBe(5);
});

it('keeps every screen below an opaque header (iOS 26 makes a header without a background translucent)', async () => {
  signOutState();
  await render(<RootLayout />);
  expect(lastStackScreenOptions).toMatchObject({ headerTransparent: false });
});
