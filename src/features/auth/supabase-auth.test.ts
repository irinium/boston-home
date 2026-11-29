import * as WebBrowser from 'expo-web-browser';

import { supabase } from '@/lib/supabase';

import { authRedirectUrl, googlePorts, sendEmailCode, signInWithGoogle, signInWithPassword, verifyEmailCode } from './supabase-auth';

jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { signInWithOAuth: jest.fn(), exchangeCodeForSession: jest.fn(), signInWithOtp: jest.fn(), verifyOtp: jest.fn(), signInWithPassword: jest.fn() },
  },
}));
jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: jest.fn() }));
jest.mock('expo-linking', () => ({ createURL: (path: string) => `bostonhome://${path}` }));

const auth = supabase.auth as unknown as Record<string, jest.Mock>;
const browser = WebBrowser.openAuthSessionAsync as jest.Mock;

beforeEach(() => jest.clearAllMocks());

it('returns to the app deep link', () => {
  expect(authRedirectUrl()).toBe('bostonhome://auth-callback');
});

it('signs in with Google through the browser and PKCE, asking only for the email', async () => {
  auth.signInWithOAuth.mockResolvedValue({ data: { url: 'https://auth/google' }, error: null });
  browser.mockResolvedValue({ type: 'success', url: 'bostonhome://auth-callback?code=c1' });
  auth.exchangeCodeForSession.mockResolvedValue({ error: null });
  await signInWithGoogle();
  expect(auth.signInWithOAuth).toHaveBeenCalledWith({
    provider: 'google',
    options: { redirectTo: 'bostonhome://auth-callback', skipBrowserRedirect: true, scopes: 'openid email' },
  });
  expect(browser).toHaveBeenCalledWith('https://auth/google', 'bostonhome://auth-callback');
  expect(auth.exchangeCodeForSession).toHaveBeenCalledWith('c1');
});

it('passes Supabase errors on', async () => {
  auth.signInWithOAuth.mockResolvedValue({ data: { url: null }, error: { message: 'disabled' } });
  await expect(googlePorts.authorizeUrl('r')).rejects.toEqual({ message: 'disabled' });
  auth.signInWithOAuth.mockResolvedValue({ data: { url: null }, error: null });
  await expect(googlePorts.authorizeUrl('r')).rejects.toThrow('no_url');
  auth.exchangeCodeForSession.mockResolvedValue({ error: { code: 'bad_code_verifier' } });
  await expect(googlePorts.exchangeCode('c')).rejects.toEqual({ code: 'bad_code_verifier' });
});

it('treats a dismissed browser as no result', async () => {
  browser.mockResolvedValue({ type: 'dismiss' });
  expect(await googlePorts.openBrowser('u', 'r')).toBeNull();
});

it('sends and verifies email codes for the normalized address', async () => {
  auth.signInWithOtp.mockResolvedValue({ error: null });
  auth.verifyOtp.mockResolvedValue({ error: null });
  await sendEmailCode(' Anna@Example.com ', 'tok');
  expect(auth.signInWithOtp).toHaveBeenCalledWith({
    email: 'anna@example.com',
    options: { shouldCreateUser: true, captchaToken: 'tok' },
  });
  await verifyEmailCode('Anna@Example.com', ' 12345678 ');
  expect(auth.verifyOtp).toHaveBeenCalledWith({ email: 'anna@example.com', token: '12345678', type: 'email' });

  auth.signInWithOtp.mockResolvedValue({ error: { status: 429 } });
  await expect(sendEmailCode('a@b.co', 'tok')).rejects.toEqual({ status: 429 });
  auth.verifyOtp.mockResolvedValue({ error: { code: 'otp_expired' } });
  await expect(verifyEmailCode('a@b.co', '000000')).rejects.toEqual({ code: 'otp_expired' });
});

it('signs in a local test account with its password', async () => {
  auth.signInWithPassword.mockResolvedValue({ error: null });
  await signInWithPassword(' Member@Local.test ', 'local-password-1');
  expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: 'member@local.test', password: 'local-password-1' });
  auth.signInWithPassword.mockResolvedValue({ error: { code: 'invalid_credentials' } });
  await expect(signInWithPassword('a@b.co', 'x')).rejects.toEqual({ code: 'invalid_credentials' });
});
