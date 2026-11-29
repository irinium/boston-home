import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { DevPasswordSignIn } from '@/features/auth/dev-password-sign-in';
import { signInWithPassword } from '@/features/auth/supabase-auth';

jest.mock('@/features/auth/supabase-auth', () => ({ signInWithPassword: jest.fn() }));

const signIn = signInWithPassword as jest.Mock;

beforeEach(() => jest.clearAllMocks());

it('renders nothing outside local development', async () => {
  await render(<DevPasswordSignIn onSignedIn={jest.fn()} enabled={false} />);
  expect(screen.queryByText('Sign in with password')).toBeNull();
});

it('is off by default in tests, where the flag and a local URL are not set', async () => {
  await render(<DevPasswordSignIn onSignedIn={jest.fn()} />);
  expect(screen.queryByText('Test account (local build only)')).toBeNull();
});

it('signs in a local test account and closes the sign-in screen', async () => {
  signIn.mockResolvedValue(undefined);
  const done = jest.fn();
  await render(<DevPasswordSignIn onSignedIn={done} enabled />);
  expect(screen.getByText('Test account (local build only)')).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText('Email'), 'member@local.test');
  await fireEvent.changeText(screen.getByLabelText('Password'), 'local-password-1');
  await act(async () => fireEvent.press(screen.getByText('Sign in with password')));
  expect(signIn).toHaveBeenCalledWith('member@local.test', 'local-password-1');
  expect(done).toHaveBeenCalled();
});

it('says so when the sign-in fails', async () => {
  signIn.mockRejectedValue(new Error('invalid_credentials'));
  const done = jest.fn();
  await render(<DevPasswordSignIn onSignedIn={done} enabled />);
  await fireEvent.changeText(screen.getByLabelText('Email'), 'member@local.test');
  await fireEvent.changeText(screen.getByLabelText('Password'), 'wrong');
  await act(async () => fireEvent.press(screen.getByText('Sign in with password')));
  expect(done).not.toHaveBeenCalled();
  expect(screen.getByText(/Could not sign in/)).toBeOnTheScreen();
});
