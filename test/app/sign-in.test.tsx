import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as AppleAuthentication from 'expo-apple-authentication';

import { mockAuth } from '../auth-mock';
import { mockRouter } from '../expo-router-mock';
import { resetCaptchaTokens } from '../webview-mock';
import SignInScreen from '@/app/sign-in';

jest.mock('@/providers/auth', () => require('../auth-mock'));
jest.mock('react-native-webview', () => require('../webview-mock'));
jest.mock('expo-apple-authentication', () => {
  const { Pressable, Text } = require('react-native');
  return {
    isAvailableAsync: jest.fn(),
    AppleAuthenticationButtonType: { SIGN_IN: 0 },
    AppleAuthenticationButtonStyle: { BLACK: 2 },
    AppleAuthenticationButton: ({ onPress }: { onPress: () => void }) => (
      <Pressable onPress={onPress}>
        <Text>Apple</Text>
      </Pressable>
    ),
  };
});

const available = AppleAuthentication.isAvailableAsync as jest.Mock;

beforeEach(() => jest.clearAllMocks());


it('hides the Apple button where Apple sign-in is unavailable, and offers Google', async () => {
  available.mockResolvedValue(false);
  await render(<SignInScreen />);
  await act(async () => {});
  expect(screen.queryByText('Apple')).toBeNull();
  expect(screen.getByText('Continue with Google')).toBeOnTheScreen();
});

it('signs in with Apple and closes the modal', async () => {
  available.mockResolvedValue(true);
  await render(<SignInScreen />);
  await fireEvent.press(await screen.findByText('Apple'));
  expect(mockAuth.signInWithApple).toHaveBeenCalled();
  expect(mockRouter.back).toHaveBeenCalled();
});

it('stays open when there is nowhere to go back to', async () => {
  available.mockResolvedValue(true);
  mockRouter.canGoBack.mockReturnValueOnce(false);
  await render(<SignInScreen />);
  await fireEvent.press(await screen.findByText('Apple'));
  expect(mockRouter.back).not.toHaveBeenCalled();
});

it('ignores a cancelled sign-in but reports other errors', async () => {
  available.mockResolvedValue(true);
  mockAuth.signInWithApple.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'ERR_REQUEST_CANCELED' }));
  await render(<SignInScreen />);
  await fireEvent.press(await screen.findByText('Apple'));
  expect(screen.queryByText(/Something went wrong/)).toBeNull();
  mockAuth.signInWithApple.mockRejectedValueOnce(new Error('network'));
  await fireEvent.press(screen.getByText('Apple'));
  expect(await screen.findByText(/Something went wrong/)).toBeOnTheScreen();
});

it('links to the Terms and the Privacy Policy before sign-in', async () => {
  available.mockResolvedValue(false);
  await render(<SignInScreen />);
  expect(screen.getByText(/By signing in you accept/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Terms of Use'));
  expect(mockRouter.push).toHaveBeenCalledWith('/legal/terms');
});

describe('Google', () => {
  beforeEach(() => available.mockResolvedValue(false));

  it('signs in and closes the modal', async () => {
    await render(<SignInScreen />);
    await fireEvent.press(screen.getByText('Continue with Google'));
    expect(mockAuth.signInWithGoogle).toHaveBeenCalled();
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it('stays quiet when she closes the browser, and shows other errors', async () => {
    mockAuth.signInWithGoogle.mockRejectedValueOnce({ code: 'cancelled' });
    await render(<SignInScreen />);
    await fireEvent.press(screen.getByText('Continue with Google'));
    expect(screen.queryByText('Something went wrong. Please try again.')).toBeNull();
    mockAuth.signInWithGoogle.mockRejectedValueOnce(new Error('network'));
    await fireEvent.press(screen.getByText('Continue with Google'));
    expect(screen.getByText('Something went wrong. Please try again.')).toBeOnTheScreen();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });
});

it('hides email codes in builds without CAPTCHA', async () => {
  available.mockResolvedValue(false);
  await render(<SignInScreen />);
  expect(screen.getByText('Continue with Google')).toBeOnTheScreen();
  expect(screen.queryByText('Send code')).toBeNull();
});

describe('email code', () => {
  beforeEach(() => {
    process.env.EXPO_PUBLIC_CAPTCHA_SITE_KEY = '0x4AAAAAAA-test_key';
    process.env.EXPO_PUBLIC_CAPTCHA_ORIGIN = 'https://bostonhome.app';
    resetCaptchaTokens();
    available.mockResolvedValue(false);
    jest.useFakeTimers({ now: 0 });
  });
  afterEach(() => {
    delete process.env.EXPO_PUBLIC_CAPTCHA_SITE_KEY;
    delete process.env.EXPO_PUBLIC_CAPTCHA_ORIGIN;
    jest.useRealTimers();
  });

  async function requestCode(email = 'Anna@Example.com') {
    await render(<SignInScreen />);
    await fireEvent.changeText(screen.getByLabelText(/^Email/), email);
    await fireEvent.press(screen.getByText('captcha: solve'));
    await fireEvent.press(screen.getByText('Send code'));
  }

  it('sends a code, then signs in with it and closes the modal', async () => {
    await requestCode();
    expect(mockAuth.sendEmailCode).toHaveBeenCalledWith('Anna@Example.com', 'tok-1');
    expect(screen.getByText(/We sent an 8-digit code to Anna@Example.com/)).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText(/^Code/), '12345678');
    await fireEvent.press(screen.getByText('Sign in'));
    expect(mockAuth.verifyEmailCode).toHaveBeenCalledWith('Anna@Example.com', '12345678');
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it('checks the address before sending', async () => {
    await requestCode('anna@');
    expect(mockAuth.sendEmailCode).not.toHaveBeenCalled();
    expect(screen.getByText('Please check the email address.')).toBeOnTheScreen();
  });

  it('shows the server rate limit', async () => {
    mockAuth.sendEmailCode.mockRejectedValueOnce({ status: 429 });
    await requestCode();
    expect(screen.getByText('Too many requests. Please wait a little and try again.')).toBeOnTheScreen();
    expect(screen.getByText('Send code')).toBeOnTheScreen();
  });

  it('allows a new code only after the cooldown', async () => {
    await requestCode();
    expect(screen.getByText('You can ask for a new code in 60 s')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('You can ask for a new code in 60 s'));
    expect(mockAuth.sendEmailCode).toHaveBeenCalledTimes(1);
    await act(async () => {
      jest.advanceTimersByTime(60_000);
    });
    // Every new code needs a new CAPTCHA token.
    await fireEvent.press(screen.getByText('captcha: solve'));
    await fireEvent.press(screen.getByText('Send the code again'));
    expect(mockAuth.sendEmailCode).toHaveBeenCalledTimes(2);
    expect(mockAuth.sendEmailCode).toHaveBeenLastCalledWith('Anna@Example.com', 'tok-2');
  });

  it('explains a wrong code and stops after five attempts', async () => {
    mockAuth.verifyEmailCode.mockRejectedValue({ code: 'otp_expired' });
    await requestCode();
    await fireEvent.changeText(screen.getByLabelText(/^Code/), '00000000');
    for (let i = 0; i < 5; i++) await fireEvent.press(screen.getByText('Sign in'));
    expect(mockAuth.verifyEmailCode).toHaveBeenCalledTimes(5);
    expect(screen.getByText('The code is wrong or has expired. Please try again.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Sign in'));
    expect(mockAuth.verifyEmailCode).toHaveBeenCalledTimes(5);
    mockAuth.verifyEmailCode.mockReset();
  });

  it('lets her go back and use another address', async () => {
    await requestCode();
    await fireEvent.press(screen.getByText('Use another email'));
    // The same address still waits for its cooldown; a corrected one is sent at once.
    expect(screen.getByText(/You can ask for a new code in \d+ s/)).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText(/^Email/), 'anna@example.org');
    await fireEvent.press(screen.getByText('captcha: solve'));
    await fireEvent.press(screen.getByText('Send code'));
    expect(mockAuth.sendEmailCode).toHaveBeenLastCalledWith('anna@example.org', 'tok-2');
  });

  it('sends nothing until the CAPTCHA is solved, and again after it expires', async () => {
    await render(<SignInScreen />);
    await fireEvent.changeText(screen.getByLabelText(/^Email/), 'anna@example.com');
    await fireEvent.press(screen.getByText('Send code'));
    await fireEvent.press(screen.getByText('captcha: solve'));
    await fireEvent.press(screen.getByText('captcha: expire'));
    await fireEvent.press(screen.getByText('Send code'));
    expect(mockAuth.sendEmailCode).not.toHaveBeenCalled();
  });

  it('says when the CAPTCHA cannot load, and when the server refuses its token', async () => {
    await render(<SignInScreen />);
    await fireEvent.press(screen.getByText('captcha: fail'));
    expect(screen.getByText('The check could not load. Please check the connection and try again.')).toBeOnTheScreen();
    mockAuth.sendEmailCode.mockRejectedValueOnce({ code: 'captcha_failed', status: 400 });
    await fireEvent.changeText(screen.getByLabelText(/^Email/), 'anna@example.com');
    await fireEvent.press(screen.getByText('captcha: solve'));
    expect(screen.queryByText(/The check could not load/)).toBeNull();
    await fireEvent.press(screen.getByText('Send code'));
    expect(screen.getByText('The check did not pass. Please try it again.')).toBeOnTheScreen();
    // The used token is gone: the next try needs a new one.
    await fireEvent.press(screen.getByText('Send code'));
    expect(mockAuth.sendEmailCode).toHaveBeenCalledTimes(1);
  });
});
